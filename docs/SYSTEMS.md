# Shandalar Systems Document (v1.0)

## Overview

This document defines the complete mechanical ruleset and system architecture for Shandalar.

It is the authoritative specification for:
- gameplay simulation rules
- combat resolution
- AI decision structure
- world generation logic
- state mutation authority

This document is designed to be **implementation-agnostic but execution-precise**, meaning:
- It does not describe UI or narrative intent
- It defines exact system behavior and boundaries
- It ensures deterministic simulation when implemented

---

# 1. Core Architecture Principle

Shandalar is built on a strict separation of concerns:

## 1.1 Simulation Kernel

> DuelCore.js is the single source of truth for all game state mutation.

Only DuelCore may:
- mutate GameState
- advance turns
- resolve combat
- apply effects
- execute stack (LIFO) resolution

All other systems are non-authoritative.

---

## 1.2 System Layers

### Layer 1 — Engine (Authoritative Simulation)
- DuelCore.js (combat + turn engine)
- AI.js (decision generation only)
- MapGenerator.js (world grid math)
<!-- corrected: phases.js is a first-class engine file consumed by DuelCore, AI, and cardHandlers; was missing from Layer 1 -->
- phases.js (PHASE enum and PHASE_SEQUENCE constants; consumed by DuelCore, AI, and cardHandlers)

### Layer 2 — Rules Definition
- rulesets.js (Classic vs Modern rule modes)
- keywords.js (evergreen ability definitions)
- cards.js (static card data definitions)

### Layer 3 — Application Bridge
- useDuel.js (React ↔ Engine adapter)

### Layer 4 — Presentation
- React UI components

---

# 2. Game State Model

## 2.1 GameState (central simulation object)

```json
GameState {
  player: PlayerState,
  world: WorldState,
  encounter: EncounterState | null,
  rngSeed: number,
  turnNumber: number,
  phase: string,
  stack: GameAction[]
}
```

---

## 2.2 PlayerState

```json
PlayerState {
  health: number,
  maxHealth: number,
  manaPool: ManaPool,
  deck: Card[],
  hand: Card[],
  battlefield: Permanent[],
  graveyard: Card[],
  exile: Card[]
}
```

> `exile` — Always exists as a mechanical zone. `ruleset.exileZone` is a
> UI display flag only and does not gate exile as a destination.

---

## 2.3 ManaPool

```json
ManaPool {
  white: number,
  blue: number,
  black: number,
  red: number,
  green: number,
  colorless: number
}
```

---

# 3. Turn System

Each turn is fully deterministic and processed in order:

## 3.1 Turn Phases

<!-- corrected: original listed 7 phases; phases.js PHASE_SEQUENCE defines 12 — combat is split into 5 sub-phases and CLEANUP is a separate final phase -->
1. Untap Phase (`UNTAP`)
   - untap permanents (if applicable)
   - Winter Orb, Smoke and Damping Field let one land, creature or artifact untap. The player chooses it
     (`untapOne` in `UPKEEP_CHOICE_HANDLERS`), the AI takes the best one

2. Upkeep Phase (`UPKEEP`)
   - upkeep-triggered abilities resolved; Power Surge damage applied

3. Draw Phase (`DRAW`)
   - active player draws 1 card, then one more for each untapped Howling Mine. Sylvan Library asks its controller
     after that (`drawForTurn` in `DuelCore.js`, cards with `drawStep` in `cards.js`)

4. First Main Phase (`MAIN_1`)
   - player may play cards (via GameActions)

5. Combat Begin (`COMBAT_BEGIN`)
   - priority window; instants may be cast before attackers are named

6. Declare Attackers (`COMBAT_ATTACKERS`)
   - attacking creatures declared

7. Declare Blockers (`COMBAT_BLOCKERS`)
   - blocking creatures assigned

8. Combat Damage (`COMBAT_DAMAGE`)
   - damage assigned and resolved simultaneously

9. Combat End (`COMBAT_END`)
   - end-of-combat effects expire; priority window

10. Second Main Phase (`MAIN_2`)
    - player may play cards (via GameActions)

11. End Phase (`END`)
    - cleanup effects; "until end of turn" modifiers expire

12. Cleanup (`CLEANUP`)
    - discard to hand size (human player chooses which cards via `pendingCleanupDiscard`,
      see Section 26; AI auto-discards); damage counters removed; channelActive cleared

---

# 4. Action & Stack System (LIFO Core)

## 4.1 GameAction Structure

All gameplay events are represented as actions:

```json
GameAction {
  type: string,
  payload: object,
  source: string,
  timestamp: number
}
```

---

## 4.2 Stack Rules

- All actions are pushed into a LIFO stack
- DuelCore resolves actions in reverse order
- Resolution is deterministic and seed-based
- No action resolves outside DuelCore

## S-STACK: Universal Stack Priority

All non-land spells are placed on the stack when cast. No spell resolves immediately.

Stack entry shape: { id: string, card: CardDef, caster: 'p'|'o', targets: string[], xVal: number }
Future fields (not yet active): isAbility: boolean, abilityText: string

Priority loop:
1. Spell cast -> stack.push + priorityWindow opens
2. Both players pass priority -> RESOLVE_STACK fires (top item resolves)
3. If stack still non-empty -> priorityWindow reopens
4. Repeat until stack empty -> ADVANCE_PHASE

During a priority window, only instants and instant-speed abilities may be cast.
Sorcery-speed spells are blocked by the existing guard when stack.length > 0.

Activated abilities: currently resolve immediately (not yet stacked). Stack entry
shape extended fields reserved for future implementation.

### Sorcery-Speed Enforcement

`CAST_SPELL` enforces casting restrictions before deducting mana. A card is considered sorcery-speed if `type !== 'Instant'` and `type !== 'Interrupt'`. For sorcery-speed cards the reducer enforces three conditions, returning the unchanged state (no-op) if any fails:

1. The caster (`action.who`) must be the active player (`s.active`).
2. The current phase must be in `SORCERY_SPEED_PHASES` (`MAIN_1` or `MAIN_2`).
3. The stack must be empty (`s.stack.length === 0`).

Instants and Interrupts bypass all three checks and may be cast at any time priority is held, including when the stack is non-empty (responses/counter-spells).

### Counter-Spell Targeting

Counter-effect spells (`counter`, `counterCreature`, `powerSink`,
`destroyRedOrCounter`, `destroyBlueOrCounter`) require an explicit target at
cast time:

- `targets[0]` is the `id` of a stack item (for spell-counter mode) or the
  `iid` of a battlefield permanent (for BEB/REB destroy mode).
- `resolveEff` looks up the target by id via `findStackTarget`. If the target
  is no longer on the stack at resolution, the spell fizzles.
- BEB/REB present a two-button mode picker in the UI; unavailable modes are
  greyed out. The AI prefers counter mode when a valid stack target exists.
- Spell Blast enforces CMC match against `xVal` at both cast time and
  resolution.
- Force Spike counters unconditionally (known simplification).

---

# 5. Combat System

## 5.1 Combat Flow

Combat is resolved entirely by DuelCore:

1. Attack declaration phase
2. Block assignment phase
3. Damage assignment calculation
4. Simultaneous damage resolution
5. State-based effect cleanup
6. Death processing (move to graveyard)

---

## 5.2 Damage Rules

- Damage is applied simultaneously
- A creature is destroyed if damage ≥ toughness
- Excess damage does NOT carry over unless explicitly defined by keyword or effect. An attacker without trample
  deals all of its damage to its blockers: what kills them, and the rest to the last one. What an effect prevents
  was still assigned
- An attacker that was blocked stays blocked, also when its blockers have left combat (`isBlocked`, CR 509.1h). Without
  trample it then deals no damage. A creature that Ydwen Efreet doesn't block after all is unblocked
- A creature that regenerates leaves combat (CR 701.19)
- A creature blocks one attacker. One that "can block an additional creature" can block two, and Three-Headed Cyclops
  three (`mostBlocks`): declaring another one adds it, declaring the same one again takes it back, and one too many
  replaces the last. `state.blockers` has the first and `state.alsoBlocks` a list of the others. `blocksOf` and `allBlocks` read both. Its controller
  divides its damage among them (CR 510.1d, Section 5.4)
- Unblocked attackers deal damage directly to player
- The controller of an attacker with several blockers, or with trample, divides its damage (Section 5.4). The usual
  division, which the question starts with, kills as many as it can: lethal damage to the one that needs the least, then
  to the next, and what is left tramples over. Between equals, the one with the higher mana value comes first

---

## 5.3 Timing Rules

- Each combat damage step is atomic within DuelCore: nothing interrupts it
- With first or double strike in a fight there are two damage steps, and both players can act between them (CR 510.4).
  `resolveCombat` returns after the first with `turnState.betweenStrikes` set, and the next `ADVANCE_PHASE` does the
  second without leaving `COMBAT_DAMAGE`. Who dealt damage in the first step (`turnState.struckFirst`) deals none in the
  second, whatever happens to its first strike. A hosted duel stops the player there as after blocks
- AI decisions occur before execution only
- A creature whose damage reaches its toughness, or whose toughness is 0 or less, dies after the action that caused it,
  also if it lost toughness without being dealt damage: a lord left, or a Forest was destroyed (`buryShrunken` in
  `DuelCore.js`). Not after actions for mana and declaring attackers or blockers, and not while a choice or a trigger's
  target is open (CR 704.3)

---

## 5.4 Banding (CR 702.22)

Core subsystem only (phase 1 of 3) -- no card's own stub effect (Battering Ram,
Mishra's War Machine, Nalathni Dragon, Knights of Thorn) is unstubbed here.
Several non-stub cards already carry the BANDING keyword (Mesa Pegasus,
Benalish Hero, Pikemen, War Elephant, Timber Wolves, Camel, Fortified Area's
grant to Walls, Helm of Chatzuk's temporary grant), so this is live gameplay
behavior, not a no-op keyword tag.

**Data model**: attacking creatures carry an optional `bandId` field (string,
default null). Members of the same band share the same `bandId`, assigned by
`FORM_BAND` (see below). Band membership is never cached -- every helper
computes it live off `s.attackers` + each card's current `bandId`, which is
what makes 702.22e ("a band lasts the rest of combat even if banding is later
removed from a member") and 702.22f ("a creature removed from combat is also
removed from its band") fall out for free, with no separate bookkeeping.

**`FORM_BAND` action** (`{ type: 'FORM_BAND', iids: string[] }`, dispatched
only during `COMBAT_ATTACKERS`): declares one new band from currently-declared
attacker iids belonging to the active player. Validity per CR 702.22c: every
iid must be a declared attacker, none may already have a `bandId`, at least
one member must have banding, and at most one member may lack it. One call
forms one band; a player may call it repeatedly in the same declare-attackers
step to form several bands. Un-declaring an attacker (`DECLARE_ATTACKER`
toggle-off) clears its `bandId` (702.22f).

**Propagation helpers** (`getBandMemberIds`, `getEffectiveBlockers` in
DuelCore.js, just above `resolveCombat`): `getEffectiveBlockers(ns, attId)`
returns every creature blocking *any* member of attId's band, not just attId
itself -- this is CR 702.22h/i. Because it's a live computed query rather than
something that only fires at block-declaration time, it also covers 702.22i
("becomes blocked due to an effect") automatically. It replaces every
"is this attacker blocked" check in `resolveCombat` (`!blockers.length` branch
in both the first-strike and regular damage passes) plus the Forcefield
`isUnblocked` check and the Murk Dwellers "attacked and isn't blocked" check.

**Dividing damage** (CR 510.1c, d, 702.22j, k): whoever may choose divides a creature's combat damage in any way, also
all of it to one creature. `resolveCombat` asks through `getNextDamageChoice`, and `askDivision` makes the question.

| What deals the damage | Who divides it | `pendingChoice.kind` |
|---|---|---|
| An attacker with 2+ blockers, or with trample and more damage than its blockers need to die | Its controller | `attackerDamageOrder` |
| An attacker with 2+ blockers, one of them with banding | The defending player | `bandAttackerDamageOrder` |
| A blocker of 2+ creatures, one of them with banding | The active player | `bandBlockerDamageOrder` |
| Any other blocker of 2+ creatures (Blaze of Glory, Two-Headed Giant) | Its controller | `blazeOfGloryDamageOrder` |

- With trample the attacked player can be one of the `recipients` (`player: true`), once every blocker has lethal damage
  (CR 702.19b). That counts damage on it and what other attackers deal to it in the same step, so tramplers are asked
  last. It doesn't matter if something would prevent the damage.
- Nothing is asked if there is only one way to do it, or if all of the creature's damage is prevented.
- Banding counts at the moment the damage is dealt. The names of the kinds are from when only an order was chosen.
- The question has the `damage` and the `recipients`, each with how much is `lethal`. The answer is `RESOLVE_CHOICE` with
  `shares`, the damage of each recipient by iid. The engine refuses it unless it is all of the damage in whole points.
  The only option is what happens without a choice: lethal damage to one after the other.
- `turnState.combatDamageShares` keeps the answers, by the iid of the creature that deals the damage.
- None of the damage of an attacker with trample goes to the player if one of its blockers has banding, even if it is the
  only one.
- Whoever blocked one member of a band still blocks the others when that one has left combat (CR 702.22h).
  `turnState.bandOf` remembers who was in which band.
- Each of the two damage steps asks for itself, and only about creatures that deal damage in it (CR 510.4). Whoever
  died to first strike takes no part in the second division. The answers of the first are cleared then. `turnState.firstStrikeDealt` remembers a pause in between.

`resolveCombat` is re-entrant: with a question open it returns with `pendingChoice` set. `RESOLVE_CHOICE` stores the
answer and calls `resolveCombat` again, until combat resolves and the shared `finishCombatDamagePostSteps` runs (trigger
queue, creatures that had to attack, win check).

**AI**: `chooseBandingDamageOrder` answers. Its own creatures: all on one that survives it or dies anyway, or spread so
that nobody dies, or else all on the least valuable. The player's: whatever kills the most value, or the usual division
if that tramples over. Rollouts (`stepOnce` in `MCTS.js`) always take the usual one. It forms a band when a
creature worth less can protect a better one (`getBandFormationAction`).

**UI**: `BandFormationPanel` (`src/ui/Card/` desktop, `src/ui/Mobile/`
mobile) renders during `COMBAT_ATTACKERS` only when a declared attacker
actually has banding; it lets the active human player toggle a subset of
not-yet-banded attackers and dispatches `FORM_BAND`. The 702.22j/k choices
get a screen of their own in the Godot version (`DamagePanel.cs`): less and more for each creature, and a card takes
all that is left. It starts with the usual division (`start` from `duelFlow.js`), or with nothing among the player's own
creatures. The web version only offers the one option in its `ChoiceModal`.

**Explicit simplifications (out of scope for phase 1, do not re-derive from
first principles in a future session)**:
- The "bands with other [quality]" variant (CR 702.22b/c) is not modeled --
  no card in this project's pool uses it.
- Banding does not let a band satisfy a blocker's "must block a specific
  creature" restriction (the CR 702.22c parenthetical about bypassing block
  restrictions). Same documentation convention as Brainwash's payment-UI
  simplification -- noted here, not built.

**Phase 3 additions (card unstubbing)**: Battering Ram, Mishra's War Machine,
Nalathni Dragon, and Knights of Thorn are unstubbed, closing out all 3 phases
of this feature. Two small additions to the trigger vocabulary, both
structural rather than card-specific:
- `ON_COMBAT_BEGIN` event, emitted once on the transition into
  `PHASE.COMBAT_BEGIN` -- same unscoped-per-turn-cycle shape as
  `ON_UPKEEP_START`/`ON_END_STEP`. Used by Battering Ram's "at the beginning
  of combat on your turn, this creature gains banding until end of combat."
- `scope: 'combat'` option on `eotBuffs` entries (default remains the
  standard until-end-of-turn lifetime, unchanged for every existing eotBuff
  in the card pool). A `scope: 'combat'` entry is stripped at
  `PHASE.COMBAT_END`, in the same loop that already processes
  `turnState.endOfCombatDestroy` -- narrower than the normal CLEANUP-purged
  lifetime, matching "until end of combat" wording exactly. Battering Ram's
  banding grant is the only card using it.

Mishra's War Machine's upkeep damage/discard and Battering Ram's blocked-by-
Wall destruction reuse pre-existing mechanisms unchanged (the
`yawgmothDemonUpkeep`-style upkeep switch and the `blockedByDestroyFilter`
end-of-combat-destroy idiom, respectively -- see `docs/MECHANICS_INDEX.md`
for the full per-card breakdown). Nalathni Dragon adds a
`turnState.activationCounts` per-iid counter, reset at CLEANUP alongside
`activatedOnceIids`, read by an `ON_END_STEP` triggered ability. Knights of
Thorn required no new logic at all -- protection (pre-existing) and banding
(phases 1/2) fully cover its printed text.

---

# 6. AI System

## 6.1 AI Role Definition

AI.js is a **decision generator only**.

It is responsible for:
- evaluating GameState snapshots
- selecting optimal actions
- producing GameAction objects

It is NOT responsible for:
- applying rules
- resolving outcomes
- mutating state

---

## 6.2 AI Decision Model

AI behavior follows:

1. Evaluate board state
2. Score possible actions
3. Select highest value action
4. Emit GameAction list to DuelCore

---

## 6.3 AI Constraints

- AI must be deterministic given GameState + rngSeed
- AI must not simulate combat outcomes directly
- AI must not mutate state
- AI must not bypass DuelCore stack

## 6.4 AI Module Structure (Tier 4)

`planMain` is a thin coordinator. All decisions are made by four single-responsibility helpers:

### `selectPlayableCards(state, phase)` → `{ card, effectiveCost, xVal, effectiveCmc }[]`

Pure legality filter. Iterates `state.o.hand`, skips lands (handled separately), enforces sorcery-speed timing against an empty stack, respects `castRestriction`, and rejects cards whose CMC exceeds the total available mana ceiling. For X spells, computes the maximum X value and substitutes it into `effectiveCost` and `effectiveCmc`. Returns entries ordered by `selectBestCurve` to maximise mana utilisation (Tier 5; previously sorted CMC-descending).

### `selectTarget(card, state, profile, xVal)` → `string[] | null`

Per-effect target selection. Returns `null` if the spell has no valid target or should not be cast in the current board state (returns null = skip without tapping mana). Per-effect rules:

- **Counter-spells**: requires an opponent spell on the stack (`top.controller === 'p'`).
- **Removal** (`destroy`, `exileCreature`, `bounce`, etc.): targets the highest-scoring threat via `scoreThreat`. Expensive removal (CMC ≥ 4) is withheld against trivial threats (score < 5) unless the opponent's life is ≤ 8.
- **Pump spells** (`pumpCreature`) are never cast in a main phase (`heldInMain`). See Section 6.8.
- **Wrath of God and Tranquility** (`SWEEPS`) stay in hand unless the player would lose more than the AI (`heldInMain`).
  `selectPlayableCards` leaves out held cards, so the AI can spend the mana on something else.
- **Berserk** is never cast in a main phase. See Section 6.8.
- **Burn** (`burnTarget`, Drain Life included): at the player if they have 6 life or less, or if it would kill them. Otherwise
  at the most threatening creature it can kill that has 2 power or more, is a lord, or has an ability. Otherwise at the
  player. An X spell skips creatures that would take more than 2 damage too many. Two spells of one plan never aim at the same creature.
- **Generic spells**: returns `['o']`, `['p']`, or `[]` depending on targeting direction.

### `evaluateAndCast(playable, spellTargets, virtualState, profile)` → `{ actions, newVirtualState } | null`

Scoring gate and tap-action construction. Applies `scoreSpellValue(card, virtualState, profile) * profile.greedySpells < 0.35` to skip low-value generic spells (removal and counter-spells bypass the gate). Calls `buildTapActions` and returns `null` if unaffordable. On success, immutably marks tapped sources in the returned `newVirtualState` so subsequent spells in the same plan don't over-commit mana.

**Virtual mana tracking (planMain):** `evaluateAndCast` maintains a running `poolAfterCast` that (1) credits each tapped land/artifact's mana contribution, (2) deducts the spell's full cost (colored + generic), and (3) credits any mana the spell itself produces (`effect:'addMana'`, `card.mana` array). The resulting pool is stored in `newVirtualState.o.mana`. Subsequent spells in the loop call `buildTapActions` against this post-cast pool, correctly seeing remaining mana and preventing double-counting of already-tapped sources. `applyVirtualPlay` also credits `addMana` spells for `scoreTurnPlan` scoring purposes.

**Ramp re-selection (planMain):** `selectPlayableCards` evaluates affordability at a single point in time based on `computeAvailableMana`. After an `addMana` spell is successfully cast in the primary or alt planning loop, `planMain` calls `selectPlayableCards` again on the updated virtual state (which now has the produced mana in its pool) and appends any newly-affordable candidates to the active iteration list. This allows a single-pass planner to chain Dark Ritual → follow-up spell within the same main phase.

### `planMain(state, profile, phase)` → `AITurnPlan`

Coordinator. Sequentially: (1) Channel top-up if active and helpful; (2) play a land if in hand and not yet played; (3) iterate `selectPlayableCards` → `selectTarget` → `evaluateAndCast` for each card; (4) append activated abilities; (5) append `PASS_PRIORITY`.

No `Math.random()` calls exist in the spell-casting pipeline. Profile weights are knobs that modulate deterministic thresholds, not coin-flip gates.

## 6.5 Blocking Model

### Multi-Blocker Lethal Prevention

Before the per-attacker blocking loop, `planBlock` computes `totalIncoming` (sum of all attacking powers). If `totalIncoming >= state.o.life`, the AI enters forced-chump mode: attackers are sorted by power descending, and chumps are assigned until remaining damage drops below lethal. These chumps are recorded in `alreadyBlocking` so the subsequent per-attacker loop skips them.

### Per-Attacker Priority

For each attacker the loop takes the first of these that a creature can do. Among several, the least valuable creature
blocks, and a lord counts as worth more than its size.

1. Kill the attacker and live.
2. Live.
3. Trade for an attacker worth at least as much. Never with a lord, and not over a small hit (below 2 damage for
   profiles with aggression 0.6 or more, below 3 for the others).
4. Be given up, only if the attacker isn't blocked yet and the damage coming through would leave 4 life or less.

Both planners foresee a fight with first strike and damage already taken (`foreseeFight`) and know about landwalk.

### Attacks

- A creature with 0 power stays home, unless attacking pays another way (Merchant Ship). The AI never pays for pump
  abilities, so Frozen Shade stays home too.
- Whatever no untapped creature can block attacks.
- A creature stays home if some blocker could kill it and live. A lord also stays home from a trade.
- If the damage that the blockers can't stop would kill the player, everyone attacks.
- What is left is a real choice. KARAG (aggression 1.0) attacks. The others attack when they would win every fight.

<!-- corrected: risky-attack MCR call site (AI.js >= 0.8) was undocumented -->
When `profile.aggression` is at least 0.8 but below 1.0 (currently ARZAKON at 0.8), other risky attacks are evaluated via `getBestMove(state, candidateMoves, 400)` before committing. Lower-aggression profiles use a probabilistic coin-flip (`Math.random() < profile.aggression`).

## 6.6 Activated Abilities

### Activated Ability Timing and Stack

Non-mana activated abilities (all `activated` fields except `addMana`, `addManaAny`, `addMana3Any`)
push to the stack and open the priority window exactly like spells. Cost payment (tap + mana)
happens at activation time. Resolution occurs when both players pass priority.

Mana abilities (`addMana*`) continue to resolve immediately without using the stack, per MTG rules
(rule 605.3b).

Activated abilities may be used whenever the player has priority. The priority window opens during
`COMBAT_ATTACKERS` and `COMBAT_BLOCKERS` phases when the player has non-mana activated abilities on
the battlefield, in addition to the existing `MAIN_1`, `MAIN_2`, and `END` phases.

Stack items representing resolved abilities carry `isAbility: true`. `RESOLVE_STACK` must not
attempt to place them onto the battlefield or into the graveyard.

### AI Activated Ability Planning

`planActivatedAbilities(state, profile)` is called from `planMain` immediately before `PASS_PRIORITY`. Currently handles:

- **Triskelion-style ping** (`activated.effect === 'triskelionPing'`): spends a `P1P1` counter to kill the highest-threat creature with exactly 1 remaining toughness. If no creature can be one-shot, fires at the opponent's face only when their life is ≤ 5.

- **Creatures that tap** (`planTapper`: Prodigal Sorcerer, Orcish Artillery, Royal Assassin, Merfolk Assassin): in any priority window and in
  its own main phases. They kill the best creature that they can. Damage goes to the player if it wins, or at the end of the player's turn. Orcish
  Artillery only shoots a creature while the AI has more than 8 life. These creatures don't attack, unless they have 2 power or the attack wins.
- **Goblin Balloon Brigade** (`planTakeOff`): before combat, if that gets it past every blocker.

After blocks and in response (Section 6.8), the AI also uses:

- **Regeneration** (`planRegeneration`): on its most valuable creature that would be destroyed by its fight, or by the player's spell or ability on the
  stack. It uses the creature's own ability, then The Brute, Ragnar or Elephant Graveyard, then Death Ward. `planAttack` and `planBlock` count on it
  for each creature that the AI can pay for, once for each mana.
- **Pump abilities** (`planPump`, such as Shivan Dragon, Frozen Shade and Holy Armor): with all its mana on an unblocked attacker, or on a creature whose fight gets
  better. It keeps mana for a counterspell in hand, and stops after three for Dragon Whelp and Nalathni Dragon.

It doesn't use Clockwork Beast's ability or Mishra's Factory.

## 6.7 Mulligan

`shouldMulligan(state)` is evaluated at the top of `aiDecide` before any phase dispatch. Rules:

- Only fires on turn 1 when the AI battlefield is empty and no lands have been played.
- Mulligan if the opening hand has 0 or 1 lands.
- Mulligan if the opening hand has `handSize - 1` or more lands (e.g. 6 of 7, or 5 of 6).
- Capped at 2 mulligans total (`state.o.mulls < 2`).
- Never mulligans below 5 cards.
- Returns a single `{ type: 'MULLIGAN', who: 'o' }` action; no PASS_PRIORITY is appended.

## 6.9 AI Strategic Depth (Tier 5)

### Curve Fitting

`selectPlayableCards` returns candidates ordered by `selectBestCurve`. The greedy descending pass selects the highest-CMC affordable card, subtracts its cost from the budget, and repeats. A secondary pass then tries dropping each of the three most expensive candidates in turn and re-running the greedy fit; if any alternative uses more total mana than the greedy result, that alternative is returned instead. This is O(n²) on hand size (bounded at 7), so worst-case is negligible.

Note: `effectiveCmc` is a generic-mana proxy. Color requirements are enforced downstream by `buildTapActions`; if a chosen combination cannot actually be paid, `evaluateAndCast` returns null and the card is skipped.

### Plan Scoring

`planMain` generates two candidate turn plans from the same `selectBestCurve` card set:

1. **Primary (greedy)**: cards executed in the order returned by `selectBestCurve` (highest-CMC first after budget optimisation).
2. **Alternative (tempo)**: same cards executed cheapest-first.

Each plan is simulated against a virtual state using `applyVirtualPlay` and scored with `evaluateBoard`. The plan with the higher score is executed. Because both plans use the same card set (just different order), the difference in score reflects target selection ordering and mana-availability differences across the two sequences.

### MCTS Expansion

Profiles with `aggression >= 0.9` (currently KARAG at 1.0) use `getBestMove(virtualState, candidates, 600)` to pick between the two plans instead of direct score comparison. The `candidates` array wraps each plan as a `{ action: { type: 'PLAN', actions }, label }` object. If MCTS does not recognise the `PLAN` action type and returns null, the selector falls back to `evaluateBoard` score comparison automatically.

### Performance Constraint

Turn calculation is budgeted at 500ms p95 on a mid-range device. If profiling shows this exceeded: (1) lower MCTS iterations from 600 to 300 or remove the MCTS branch; (2) if still exceeded, evaluate only one plan (drop the alternative-plan generation).

## 6.10 Creature Evaluation (Forge CreatureEvaluator Port)

`evaluateCreatureValue(card, state)` (AI.js) replaces the old flat `getPow()` sum inside `sumCreaturePower()` / `evaluateBoard()`. It scores a single creature's board value with per-keyword nuance instead of treating all same-power creatures as equal, ported from Card-Forge/forge's `CreatureEvaluator.java` (GPL-3.0; see `THIRD_PARTY_NOTICES.md`). Only the algorithm and point weights were ported -- the Java is not mechanically translated line-for-line.

Base value 80 + 20 (the AI evaluator does not distinguish token from non-token creatures -- out of scope for the S28 token-creation work, since `AI.js` is a protected read-only-planner file -- so every creature still counts as "non-token" for this formula), then:
- Power * 15, toughness * 10, cmc * 5.
- Evasion: flying (power*10), fear (power*6), menace (power*4). Horsemanship/intimidate/skulk are not in this engine's keyword set and are not scored.
- Double strike (10 + power*15) else first strike (10 + power*5), deathtouch (+25 flat), lifelink (power*10), trample when power>1 ((power-1)*5), vigilance (power*5 + toughness*5).
- Reach (+5, only when the creature does not also have flying, matching Forge's own condition).
- Indestructible (+70); hexproof (+35) else shroud (+30); protection (+20).
- Defender: `-(power*9 + 40)`.
- Untapped: +1.

Deliberately not ported (no Shandalar equivalent -- verified against `src/data/keywords.js` and the engine's combat/SBE code, not assumed from the Forge source): token/counter-based scoring (shielded counters, stun counters, paired/soulbond, encode), energy/detain/goad, cumulative upkeep/echo/fading/vanishing upkeep triggers, infect/wither/toxic (the `INFECT` keyword still exists in `keywords.js` but still has no combat-damage implementation in `DuelCore.js` -- see S28.5 for what poison-counter support now covers, which is narrower than the `Infect` keyword), and Eldrazi/bushido/flanking/exalted/melee/prowess/absorb/outlast (no counterpart keywords at all).

`evaluateBoard(state)` itself is unchanged in shape -- still `(myPower * 2) + lifeDelta + (cardDelta * 1.5) - (theirPower * 1.5)` -- only `sumCreaturePower()`'s per-creature term changed from raw power to `evaluateCreatureValue()`. Both functions are exported for direct testability; no other AI.js call site changed.

## 6.8 AI Instant-Speed Response

`planInstantResponse(state, profile)` is invoked by `getAIPlan` when `priorityWindow === true` and it is the player's turn, or the player's spell or ability is on top of the stack. Abilities (Section 6.6) come before instants. The hook in `DuelScreen.tsx` triggers a 200 ms delayed call to `aiDecide` when those conditions hold and the AI has not already passed (`priorityPasser !== 'o'`).

### Trigger Conditions

<!-- corrected: effect lives in useDuelController.ts, not DuelScreen.tsx; extracted per TD-001 resolution -->
The effect that triggers this response lives in `useDuelController.ts` (AI priority window effect).

- `state.priorityWindow === true`
- `state.active === 'p'` (player's turn — AI is the reactive side)
- `state.priorityPasser !== 'o'` (AI has not already passed this window)
- `state.over === null`

### Instant Selection Rules (evaluated in order)

1. **Counter-spells**: cast if there is an opponent spell on the stack (`stackTop.caster === 'p'`), the counter type matches the spell's color/type, and `spellThreat ≥ 3` OR `profile.greedySpells ≥ 0.7`. Threat = `card.cmc + (creature ? 2 : 0) + (burn effect ? 3 : 0) + (wrathAll ? 10 : 0)`.
2. **Instant removal** (`destroy`, `exileCreature`, `bounce`, `destroyTapped`): cast during `COMBAT_BLOCKERS` phase if attacking threats exist; targets the highest-scoring threat via `scoreThreat`.
3. **Burn at face**: cast only when damage would be lethal to the player (`dmg >= state.p.life`). Held otherwise.
4. **Fog**: cast if incoming attack damage ≥ 4 or AI life ≤ 8.
5. **Pump spells** (`pumpTarget`): cast in `COMBAT_AFTER_BLOCKERS`, on either player's turn, with an empty stack. First on an
   unblocked attacker, if that makes the attack lethal. Otherwise on the AI's creature whose fight improves the most, by
   living or by killing what it fights. If no fight improves, the AI keeps the spell. Righteousness only goes on a blocker.
6. **Berserk** (`berserkTarget`): in `COMBAT_AFTER_BLOCKERS`, on its own attacker if that wins the duel, or on a good attacker of the player, if the AI has 5 life left after the damage.

At most **one instant is cast per priority window**. After casting (or if no action is taken), `PASS_PRIORITY { who: 'o' }` is always appended.

### Infinite-Loop Guard

`DuelScreen.tsx` gates the effect on `s.priorityPasser !== 'o'`. After the AI's `PASS_PRIORITY` is processed by DuelCore, `priorityPasser` becomes `'o'`, re-triggering the effect with a failing guard. The prior `setTimeout` is cancelled by cleanup, preventing a second dispatch.

---

# 7. World System

## 7.1 World Grid

MapGenerator.js defines a fixed coordinate system:

- Grid size: 32 x 22
- Each cell represents a node in overworld space

---

## 7.2 Node Types

- Combat
- Event
- Merchant
- Boss
- Empty / Travel

---

## 7.3 Generation Rules

- Map generation is deterministic from rngSeed
- Node placement is mathematically derived
- No runtime randomness outside seed system

### 7.3.1 Terrain Distribution (coherent value noise)

Terrain biomes are assigned from a deterministic low-frequency **value-noise field**
(two cosine-interpolated lattice octaves, cell sizes 8 and 4), not per-tile random.
This clusters biomes into **connected regions** so the renderer can autotile them.

- The terrain step consumes a fixed **241 rng() draws** (the two lattices: 54 + 187),
  all up front; field sampling and biome assignment use no rng. Determinism preserved.
- Land biome proportions are made exact by **quantile-remapping** the field over land
  tiles against cumulative cut points `[0.28, 0.48, 0.68, 0.82]`, mapped to a
  **cost-monotonic ladder**: ISLAND -> PLAINS -> FOREST -> SWAMP -> MOUNTAIN. This keeps
  high-cost SWAMP a thin band rather than a basin.
- The outer **water ring** persists, with a noise-perturbed (wavy, connected) coast.
- Connectivity is still enforced by the existing flood-fill pass: any land unreachable
  from the player start is converted to water, so clustered terrain never traps the player.

---

# 8. Ruleset System

## 8.1 Purpose

rulesets.js defines global rule behavior variations:

- Classic ruleset (original MTG-inspired behavior)
- Modern ruleset (updated mechanics and simplifications)

---

## 8.2 Scope of Influence

rulesets may modify:
- turn structure rules
- resource generation behavior
- keyword interpretation
- combat edge cases

---

## 8.3 Constraints

- rulesets do NOT directly mutate GameState
- rulesets are read-only configuration layers for DuelCore

---

## 8.4 Card sets

- A journey (Sections 34 and 35) starts with a card set, and it brings its ruleset. Both stay the same until the journey ends.
  `src/data/cardSets.js`. A journey has two to choose from, both by the Classic ruleset: Classic, the 901 cards of the original game and its
  expansions, and Spectral Chaos (Section 8.5). The start asks which.
- A single duel and the sandbox ask for a card set too. Both players use decks of that set, by its ruleset.
- Shops, rewards, starting decks, the themes of the Ascent, the sandbox and the enemies' decks have only cards of the set.
- `CARD_DB` has 7 cards that belong to no set yet. Journeys from before card sets keep those they own, and the ruleset
  the player had chosen. What a town had in stock stays there too.
- A set can be `hidden` while it isn't finished. Nobody gets to choose it for a journey then, but single duels and the
  sandbox still offer it. **Premodern** is hidden now: the cards from Fourth Edition to Scourge that are built, without the
  banned ones. Those of Classic are in `premodernLegal.js`. Its decks (`decksPremodern.js`) are the drafts of `TEMPEST_PLAN.md`
  that can be built so far.

## 8.5 Spectral Chaos

The set that was never released. 418 of its 429 cards are in `src/data/cardsSpectralChaos.js`, and 8 more are the same as
in Classic. Its cards aren't in `CARD_DB`, because the web version
deals from that. `ALL_CARDS` in `cards.js` has both, and the engine looks cards up there. A card that shares its name
with a different one in Classic or Premodern has an id that ends in `_spectral`.

Its enemies (`src/data/decksSpectralChaos.js`, `docs/SPECTRAL_CHAOS_WORLD_PLAN.md`):

- 32 decks, each with the key of the Classic deck of the same enemy, after `SC_`. 60 cards, or 40 for a mage. `deckIn` gives
  the deck for a journey. Who has no deck of their own, such as a guest at an inn, plays that of somebody else.
- Every third guard of a dungeon plays one of 5 Chaotic decks, in two colors that are enemies. Machines don't.

What a journey with it does differently (`CARD_SETS`, approved by the owner, 2026-12-31):

- **Starting decks** have no cards that do nothing alone: those that need a second color or certain other cards, or only work
  against one color (`LONELY` in `startingDeck.js`). Shops and rewards have them. From Magician on, the second color of a
  campaign's deck is a friend of the first (`FRIENDS` in `difficulties.js`), and any others are drawn as in Classic.
- **The Nine Treasures** take the place of the Power Nine, in the score and on the black market: the five Stones, Mox
  Diamond, Undiscovered Country, Discovered Country and Spectral Chaos. The two lands turn up wherever any rare card does.
- **Quests:** "Purge the Risen" pays the set's own Swords to Plowshares, and "Prove Your Power" pays Satan's Reward.
- **Very rare cards** (`veryRare`, 121 of them) count as rare. They turn up half as often as other rare ones in rewards,
  chests and shops, and cost half as much again.
- **The Ascent** has themes of its own and offers a second color (Sections 35.3 and 35.6).

The art of these cards ships with every release, with RagingRiver's permission, and is not in the repository
(`godot/ChaosArt/SOURCES.md`). These cards name no artist. Basic lands, and the other cards that Classic has too, keep
their Classic art.

Rules that only this set has:

- **Chaotic** is a supertype, like Legendary. Any kind of card can have it ("Chaotic Sorcery"), and it stays what it is
  otherwise. It does nothing by itself, but other cards ask for it.
- **Landhome** ("Foresthome", `landhome`): the creature can't attack unless the defending player controls such a land.
  When its controller controls none, it is sacrificed. "Chaotic" stands for any chaotic land.
  SIMPLIFICATION: the second half is checked once each turn, in its controller's end step, as for Island Fish Jasconius.
- **Chaotic landwalk** (`landwalkChaotic`): can't be blocked while the defending player controls a chaotic land.
- **One of each** (`onlyOne`: Promontory, Mesa, Fen, Bog, Coral Reef): can't be played while you control one of that name.
- **Helm of Disorder and Helm of Order** (`onChaoticSpell`) trigger once a chaotic spell has resolved. A countered one,
  or one whose targets are all gone, doesn't count.
- **Order** (`taxesChaotic`): an opponent's chaotic spells cost {3} more.
- **Arbez** (`swapsWhiteAndBlack`): SIMPLIFICATION: a land that makes white or black mana makes the other one as well.
  Mana from anything else keeps its color.
- **Flash** (Rapid Flight): the spell can be cast whenever an instant could be.
- **Vicarious Entity** (`survivesZeroLife`): its controller doesn't lose for having 0 or less life. If it leaves by then,
  they lose at once.
- **Homesickness** turns every landwalk of every creature into the landhome of the same land, in layer 6 and in timestamp
  order. `computeCharacteristics` returns the result as `landhomes`. SIMPLIFICATION: a landwalk that lasts until end of
  turn has no timestamp in this engine, so Homesickness changes it too, even if it came later.
- **Protection from colorless** (Telmarian Acolyte, Colorless Ward) works like protection from a color, against whatever
  has no color. That includes most artifacts, and lands.
- **Bad Karma** triggers for each Swamp that is untapped after an action and was tapped before it, whatever untapped it.
  Taking back a tap for mana doesn't count.
- **Purification** makes everything but lands and artifacts white, in layer 5 and in timestamp order.
- **Damping Fields** are Circles of Protection that cost 1 life instead of mana.
- **Indestructible lands** (Blessed Land, and Consecrate Land of Classic): `destroyLand` doesn't destroy them, whatever
  asks for it.
- **Page's Lace**: its caster picks one of the five colors while casting it (`toColor`).
- **Page's Ward** asks for a color when it enters and at the beginning of each of its controller's upkeeps. The creature
  has protection from the last one, and the Ward stays on.
- **Stream of Healing** (`xIsYourCreatures`, `fixedXOf`): X is the number of creatures its caster controls, and can be 0.
  They pay for it, and can't choose another X.
- **Arizona Phoenix** is cast by exiling a creature card from your graveyard, whose power sets its base size. If that power
  isn't a printed number, it is 3/3. A Phoenix that enters without being cast is 0/0, so it dies.
- **Cleric of Sameze and Medical Training** lend a creature an ability. SIMPLIFICATION: next to its own abilities, a
  creature can have only one lent ability at a time. X of Medical Training is at least 1 and is paid with green mana only.
- **Oasis** (`makesInstead`): the land makes exactly {G}{W}. Mana Flare and the like still add theirs.
- **Hyperion** swaps the powers that two attacking or blocking creatures have as the ability resolves. Later changes count
  on top. If either one is no longer a legal target, nothing happens.
- **Reflection** (`turnState.reflections`): all damage that the chosen source deals the next time, to anyone, is dealt to
  the source if it is a creature, or else to its controller. Damage to several targets at once is all sent back.
- **Sanctuary** (`takesNoDamage`): its creature is dealt no damage and can't attack or block. In each of their upkeeps, its
  controller may move it to another creature that it can target.
- **Mental Agility** costs {U} more for each Mental Agility on the battlefield, no matter whose.
- **Dolphin King** (`dolphinHelp`): another dolphin of its controller's that is tapped for mana gives {C} more.
- **Sultanic Ardor** looks at a creature's size right after it enters. Each player draws at most one card a turn from it.
- **Great Flood** spares creatures that fly, or have islandwalk or islandhome (`floats`). After that all lands of both
  players make {U} instead of their own mana for the turn, as with Deep Water.
- **Blue Whale** exiles what it fought at the end of combat. The creatures come back as soon as it leaves the
  battlefield. If it has left before the end of combat, it exiles nothing.
- **Updraft** gives every creature flying, in layer 6 and in timestamp order.
- **Two-sided cards** (`back`, effect `transform`: Tadpole // Giant Frog, Caterpillar // Moth). Transforming swaps name, types, size,
  color (Moth is white) and abilities for those of the other side. The card stays where it is, with its counters, damage, Auras and effects, and it
  stays tapped. There is no way back. In every other zone it is its front side (`faceId` tells that the back shows). A
  copy of a side is that side for good, and can't transform.
- **Illusions of Grandeur** (`cumulative_U`, `swingsLife`): it gets an age counter at each of its controller's upkeeps, and
  they pay {U} for each one or sacrifice it. They gain 20 life when it enters, and lose 20 when it leaves for any reason.
- **Illusion** (`mod.toll`): the enchanted creature gets the age counters. Its controller pays {1} or 1 life for each one,
  in any mix, or sacrifices the creature.
- **Copy Enchantment** enters as a copy of an enchantment, or as itself. As a copy of an Aura, its controller picks what
  it enchants, without targeting. If nothing fits, it goes to the graveyard. Choices such as a color are made anew.
- **Imprison** exiles a creature until it leaves (`heldBy`). At each of its controller's upkeeps they may pay {2}, and if
  they don't, the other player may. If nobody does, it is sacrificed. SIMPLIFICATION: its target is chosen while casting.
- **Color Hack** changes one word or symbol of a spell or permanent for good (`hackPlaces`, `hackWord`): a landwalk or
  landhome, a protection, a color that the card looks for, the mana it makes, a basic land type, or one symbol in the cost
  of an ability. The mana cost and the card's own color never change. SIMPLIFICATION: only those places count, so it
  finds nothing in most instants and sorceries.
- **Urza's Spectral Shift**: its caster picks a color, or colorless, for each of the X mana as it resolves.
- **Magic Marker**: its caster picks the permanent, and then to remove 1 or 2 of its counters or to add 1 or 2 of a kind
  that it has.
- **Shadow** comes back from the graveyard once two creature cards with other names lie above it. What went there later is
  above. It doesn't trigger again while that ability waits.
- **Black Widow** (`damageAsCounters`): damage that isn't prevented becomes -1/-1 counters. It isn't dealt, so nothing that
  asks for damage dealt triggers.
- **Vile Incantation** (`xIsToughness`): X is the toughness of the creature that is sacrificed, and part of the cost.
- **Cremation**: {U} for each point of the exiled card's printed toughness, or {U}{U}{U} if that is X or \*.
- **Deathshriek** (`xIsTheirCreatures`): X is the number of creatures that its caster doesn't control as they cast it.
- **Hand of Anubis**: the creature goes to its owner's hand instead of dying, this turn. A sacrifice counts too.
- **Injury** (`mod.injures`): a -1/-1 counter each time the creature untaps, for any reason. It taps when Injury enters.
- **Waterfall** (`makes`): the land makes {U}{U}, and nothing else.
- **Deadly Inflation**: {G}{G} more for each {G} in the cost of an opponent's spell.
- **Floating Skull**: its controller may add {U} for each point of damage dealt to it.
- **Lunacy**: a shock counter at each of its controller's upkeeps, and none again at the fourth. Black creatures get -1/-1,
  +1/+1, +3/+2 or +1/+1 with 0 to 3 counters.
- **White Doom**: at each player's upkeep they lose 1 life for each white permanent they control. Then they may sacrifice
  nontoken permanents, one after the other, for 1 life each.
- **Medusa**: whoever blocks her or is blocked by her has defender from then on.
- **Goblin Foresters** (`twoMana`): the Forest is sacrificed as the ability is used, and the player picks two mana, each black or
  red. It is a mana ability, so it doesn't use the stack.
- **Bog Orcs** (`swampFor`): the land is a Swamp and nothing else until the upkeep of whoever used the ability begins.
- **Air Turbulence**: it can only enter on a creature that flies. SIMPLIFICATION: it stays on, although the creature doesn't
  fly any more.
- **Blight** (red, `spreadsAlike`): it destroys the land when that becomes tapped. Then it goes on to a land of the same
  player that shares a basic land type with that one, and that player picks which. Without one it goes to the graveyard.
- **Incessant Tomtoms**: white spells cost its controller's opponents {1}{W} more, and their white creatures get -1/-1.
- **Lesser Red Demon** (`eatsLands`): the rule of Lesser Black Demon, with a land.
- **Stream of Destruction** (`xIsArtifacts`): X can't be chosen. It is the number of artifacts on the battlefield as it is cast.
- **Prometheus**: only its controller sees the card.
- **"All" creatures** (`lordItself`): Dead Orc Swordsman and Gahchgah One-Eye count themselves.
- **Martyr**: its controller picks another creature of theirs and a source. The next damage from that source to that
  creature this turn is dealt to Martyr instead, all of it, if Martyr is still there.
- **Wall of Death** (`spiteOf`): its controller picks another target. The next time the Wall would be dealt damage this turn,
  it is dealt 1 less and deals 1 damage to that target. The ability can't be used again before that.
- **Avenger**: 2 damage to a creature that killed another one this turn, or to a player who controlled what did
  (`turnState.killers`). To kill is to destroy the creature, or to have dealt damage to it before it died that turn. The
  source's controller at that time counts. SIMPLIFICATION: its two abilities are one, and the target decides.
- **Ophion** (`ophionMark`): the marked creature is exiled the next time it would die, on any turn, and its controller gets a
  2/2 black Zombie. When that Zombie dies, the card goes to its owner's graveyard. If the Zombie leaves in any other way,
  the card stays in exile. SIMPLIFICATION: Hand of Anubis and exile effects of that turn come first.
- **What can pay for X** (`xLimits`, `xSymbols`): only red and green mana for Fireblast, at most two of each color and two
  colorless for Prismatic Blast, and one of each for Shock Wave. The rest of the cost doesn't count toward that. No higher X is
  offered than that mana allows, and the game picks which mana goes where.
- **Fireblast** (`burnsForGood`): the creature can't be regenerated this turn.
- **Several targets with their own damage** (`burnEach`): Grenade (3, 1 and 1), Orcish Flamethrower (X and X, and X+2 to its
  caster) and Plasma Balls. The targets have to be different creatures or players, and there have to be enough of them. If one
  is gone by then, the others are still hit. All of it is dealt at once.
- **Plasma Balls** (`ways`): its caster picks whether to pay a kicker, and which one, as they cast it. Only one can be paid.
- **Both players die from one spell or ability** (`allAtOnce`): the duel is a draw, whoever cast it (CR 104.4a). This goes for
  every card of every set, such as Earthquake, Hurricane and Psionic Blast.
- **Energy Boost** (`turnState.boosts`): the next time that the red creature or red spell deals damage this turn, everyone it
  hits then takes X more. X is the number of red creatures that the caster controls as Energy Boost resolves.
- **Keldon Walker** (`untappedBasic`, `walkOfTapped`): tapping the land makes no mana. The Walker has the landwalk of every
  basic land type of that land until end of turn. It can block a creature in spite of a landwalk (`blocksLandwalkers`).
- **Mana Beetle** (`graveMana`): a mana ability in its owner's graveyard. It shows next to their hand there, and doesn't count
  toward the hand size.
- **Starburst** (`damageShieldMode: "burst"`): the next damage from a noncreature source to the creature is prevented, and
  each creature is dealt half of it, rounded down, the saved one too.
- **Pax Oliphant** (`attackPrice`): the mana is paid as it is declared as an attacker, from the pool or else by tapping the land
  that makes the fewest colors. It can't be declared without that mana, and nothing forces it to attack.
- **Spectral Growth** (`mod.makesAny`): the land taps for one mana of any color, or for what it made before.
- **Atlas** (`extraLand`, `landDrops`): one more land each turn for each Atlas.
- **El Timtor's Charm** (`pumpHostBy`): whoever controls the Aura uses it, on whatever creature it enchants. If the Aura is gone
  by then, the creature that it enchanted is still affected.
- **High Quickling** (`onlyWallsBlock`): only Walls can block that creature this turn.
- **Tempest**: the Auras are destroyed first, so a creature that only flew because of one isn't hit.
- **Hanging Vines**: looks at who flies after everything that gives or takes flying.
- **Tinkerer** (`drawsOnArtifact`) and **Old Man Willow**: their controller is asked whether to pay.
- **Lifestealer** (`hardenAtACost`): needs another creature of its controller as a target.
- **Craw Chameleon** (`recolorSelf`): one ability for each color, paid with one mana of it. The color lasts until end of turn.
- **Fizzle** (`destroyThenSacrifice`): its caster picks what to sacrifice once the targets are destroyed. X is the number of
  targets chosen, also if some of them are gone by then. If all of them are, nothing happens.
- **Worshipper of the Holy Flame** (`swapsWhiteAndRed`): until end of turn, lands of its controller that make white mana can make
  red, and the other way round, as with Arbez. SIMPLIFICATION: mana in the pool, and from anything but a land, doesn't change.
- **Lemming** (`joinsFights`): if its controller declares any attacker or blocker, the Lemming is added when the declaration is
  final, if it could be declared. It never pays for an attack. It blocks the weakest attacker that it can.
- **Forbidden Lore** (`mod.lends`): the land has the ability for whoever controls the land. They pick the boost as it resolves.
  What takes away the land's own abilities, such as Blood Moon, doesn't take this one.
- **Drought** (`parched`): the caster picks up to X Islands as it enters. They don't untap in an untap step, also once Drought
  is gone. SIMPLIFICATION: if something else untaps one, the effect is over for that land.
- **Frumious Bandersnatch** (`deathBurst`): goes by the damage and the blocks of the whole turn, not only of the last fight.
- **Alter Land** (`alterLand`): changes the type and its mana for as long as the land stays on the battlefield. The name stays.
- **Lifebringer** (`turnState.lifeDoubled`): each use of its ability doubles every life gain of its controller until end of turn.
- **Creatures that count** (`grows`): Mystic Spirit gets +1/+1 for each enchantment on the battlefield, Ice Fiend for each other
  creature of its controller, and Life Leech by its controller's life. The boost applies with the others that aren't counters.
- **Lords of a color** such as Frost Fiend and Harpy (`lordItself`): their change applies to every creature of the color, on both
  sides, and to themselves if they have the color.
- **Banshees** (`lastWail`) and **Meemies** (`meemiesUpkeep`): the damage hits every creature and both players at once.
- **Mildeworm** and **Ice Maiden** (`growsFor`): their controller may pay once in each of their upkeeps, as for Old Man Willow.
- **Fidget** (`beganTurnUntapped`): what counts is whether it was untapped before the untap step.
- **The Antimanas** (`manaFor`): they count the caster's tapped lands by land type, so a dual land can count for both colors.
  Like any instant they use the stack, so the opponent can respond.
- **Convert Creature** (`tapsHost`): taps the creature as it takes control. Without the {G} in the upkeep it is sacrificed.
- **Solar Flare** (`moreHandSize`): both players can keep three more cards for as long as it is on the battlefield.
- **Frenzy** (`allAttack`): as attackers are declared, every creature of the active player that can attack has to. A creature
  that needs a land to attack, and has none, stays home.
- **Hellfire & Damnation** and **Temporal Loop**: mana that they empty from the pools doesn't burn. With Temporal Loop, Auras go
  back to the hand too, and a creature that somebody took goes to its owner.
- **Total Recall**: the spell itself goes to the graveyard afterwards.
- **Sheherazad** (`youGoFirst`): the same game within the game as Shahrazad, but its caster always goes first.
- **Abilities with a time** (`only`): only in one's own turn, only in the opponent's turn, or never during combat. Lunar Ring,
  Mana Magnet, Ring of Unsummoning and Ring of Undoing have one.
- **Shylock's Mazer, Mana Magnet, Scroll of Papyrus and Orcish Canal** (`makes`) make mana in larger amounts. The player is
  asked for the colors, and paying for a spell doesn't use them up by itself. Mana Magnet (`noBurn`) keeps its controller's
  unspent mana from burning.
- **Dale and Moor** (`mixes`, `noLandPlays`): one tap makes two mana, of one color or of two. Nobody can play a land while they
  control one.
- **Terramorph** (`startsAs`, `isNow`) and **Unstable Terrain** (`seismic`): in the upkeep the first becomes the type of
  another basic land of its controller, and the second goes on to the next type: Island, Mountain, Plains, Swamp, Forest.
- **Crystal Sceptre and its like** (`lifePerSpell`), **Soul Gate**, **Lifegiver**: the life comes from a triggered ability, for
  spells of both players. Lifegiver also gives it each time that it regenerates.
- **Holy Grail** (`grail`): the 20 life only come if the card goes from the battlefield to its owner's graveyard, and only if that
  is the player who controlled it.
- **Sequential** (`form`): the last form stays until it takes another. +1/+1 counters and boosts count on top.
- **Village in the Clouds** (`unharmed`, `blocksOnlyFlyers`) and **Ethereal Shifter** (`onlyCombatHurts`).
- **Perimeterradactyl** (`sizes`): in each of its controller's upkeeps the game asks for a number from 0 to 10.
- **Ring of Undoing**: a permanent that the opponent has taken can go back to its owner's hand too.
- **Mystical Runes** (`moreHandSize`): both players keep two cards fewer, but never fewer than none.
- **Three-Headed Cyclops** (`blocksMore`) can block three creatures, see Section 5.2.
- **Madness**: its creature attacks each turn if it can, and none of its abilities with {T} work, those for mana included.
- **Shield Bearer** asks as it enters and in each of its controller's upkeeps. The choice can be any creature that it can target.
- **Elvish Ranger**: the price is the whole mana cost with its colors. X counts as what was chosen for it.
- **Greater Demon** asks for the land first and then for the creature. Without both, or if either is refused, it deals 11 damage.
- **Ion Storm** (`softensDamage`) prevents 1 damage of each source separately, also in combat.
- **Acid Rain** (`sacrificeIfNoCreatures`) is sacrificed as soon as there are no creatures, not only at the end of the turn.
- **Thief of Baghdad** keeps the artifact if it leaves. It stays tapped as long as its controller controls one that it took.
- **Poltergeist**: the artifact is destroyed at the end step even if it is no creature any more, and can't be regenerated.
- **Color Blindness**: both players can pay blue, red and green costs with any of the three. Lands and the mana pool look as
  before, and the game takes the color that is asked for first.
- **The five Stones** (`cheapens`): a spell of the color costs {1} less, for both players. If its cost has no generic mana, it
  costs one mana of that color less.
- **Mana Inversion** and **Mana Explosion**: they go by the basic lands. With the first, a basic land makes one of its two new
  colors, and every other land {C}. With the second, a basic land gives two more mana until end of turn.
- **SIFT** (`xIsDearest`): X is fixed as it is cast. The artifacts are looked for again as it resolves.
- **Punishment** and **Manaddiction**: only the difference in life counts. Manaddiction goes by the basic lands that were tapped
  before the untap step.
- **Equilibrium**: it comes after the normal draw, and counts a maximum hand size of at most 10.
- **Multichannel**: works like Channel, for any color. The first mana of the turn is free, and each after that costs 2 life.
  It can't take the last life.
- **Undo**: if the spell can't be countered, Undo goes to the graveyard.
- **Dawn of the Dead**: its creatures are black 2/2 Zombies without a mana cost until they leave the battlefield.
- **Healing Potion**: the caster picks the target of each of the 3 damage. SIMPLIFICATION: they pick as it resolves. The AI
  gives all three to one creature.
- **Copy Chaos**: works like Copy Enchantment, for any chaotic permanent, and the copy is an enchantment as well.
- **Multikicker** (`multikicker`: Swarm, Army Ants): the player says how often they pay it as they cast the spell.
- **Kaleidescope Beast** (`countsAlone`): each of its five abilities works once a turn. SIMPLIFICATION: mana from any land pays
  for them.
- **Shift, Simplicity, Stream of Consciousness and Animate Lands** change the battlefield for both players. Shift comes after
  everything else that sets or adds to power and toughness, and two of them cancel out. Simplicity takes away abilities, colors
  and what the creatures' own abilities did for others. Counters and boosts still count. Where two of them set the size of the
  same creature, Simplicity wins.
- **Equipment** (`equip`, `equipsIid`): the six pieces of Paxin's have no equip cost. The player may attach one as it enters
  and in each of their upkeeps, to a creature of theirs that is no Wall. It stays on a creature that changes sides. Those marked
  `fragile` are destroyed when their creature dies.
- **Sacrifices by both players** (`TRIBUTES`): the player whose turn it is picks everything first, then the other one, and all
  of it goes at once. Nobody is asked if they have no choice.
- **Triggers for every death** (`onAnyDeath`: Empathy, Chain Reaction, Soulitude): the player of the dead creature decides.
  Chain Reaction uses the toughness that it had, and has to hit something if it can.
- **Virus** (`mod.virus`, counter VIRUS): -2/-2, and a creature has at most one counter. Blocks spread it. The counters go
  when the last Virus does.
- **Paralyzation counters** (Spitting Cobra): they work like Paralyze. The controller is asked for {4} once in each upkeep.
- **Lucky Number and Weakstone** (`sleepers`): in the upkeep the player is asked for each tapped creature that didn't untap.
  Weakstone's price is that creature's power. SIMPLIFICATION: Lucky Number's ability works only as that question.
- **Python** (`strangles`): SIMPLIFICATION: a Python only holds and squeezes what it blocked itself.
- **Brick counters** (Bricklayer): an attacker removes as many as its power, once per combat, and deals no combat damage.
- **Ruin**: its counters count only while a Ruin is on the battlefield. With two of them, each prevents 1.
- **Lightning Rod**: the source is a permanent or a spell on the stack. SIMPLIFICATION: if the source damages several at once,
  the Rod takes what the first of them would get.
- **Distracting Imp**: the card comes back even if the Imp has gone. A token doesn't.
- **Voodoo Doll**: the target is chosen as it enters, and lasts until the Doll or that creature leaves.
- **Antiredundancy Coil**: goes by the name. The player isn't asked about the copy of each that has the most to lose.
- **Hot Potato** and **Unruly Summons** work as they are printed. The creature that a player gets is theirs from then on only
  as long as it stays on the battlefield, and goes to its owner's graveyard.
- **Playing a card from exile** (`playBy`, `lentCards`): Brainwash and Graveyard Waltz let a player play a card that lies in
  exile, for its cost and at the times it could be played from the hand. Graveyard Waltz ends with the turn, and its card is
  exiled again afterwards. A card still goes to its owner's graveyard.
- **High Treason** (`turnState.traitors`): the attacker's own controller may name one creature that doesn't attack to block
  it. If nobody does, it damages them. The other player can't block it and takes nothing from it.
- **Battle Swap**: a blocker leaves combat or blocks another attacker that it can block, and two attackers trade blockers.
  An attacker that was blocked stays blocked.
- **Defensive Maneuvers** (`noEvasion`, `mustBlock`): flying and the like stop nobody from blocking this turn. The chosen
  creatures are assigned to an attacker if the defender leaves them out.
- **Mirror**: moves Auras once blocks are final. The defender chooses, and only among hosts that the Aura can enchant.
- **Pipe** (`retargets`): SIMPLIFICATION: it changes one target. The duel screen offers those that the spell could have had.
- **Semaphore**: what is tapped to pay for it can't be chosen, since both have to be untapped once the mana is paid.
- **El Timtor's Tiny Staff** (`quiet`): the Auras on creatures give +1/+1 and nothing else while it is on the battlefield.
- **Moonstone** (`moonGift`): an artifact's ability that already costs less than {1} gives its controller {C}.
  SIMPLIFICATION: {X} isn't made cheaper.
- **Efficiency** (`wastedOn`): the damage beyond what killed a creature goes to its source, or to the player who cast it.
- **Unnatural Selection** (`free`): the spell costs nothing but the X that the player chooses. Targets are chosen first, so a
  spell without one goes to the graveyard.
- **Half mana** (`halfMana`, Undiscovered Country and Mox Diamond): `side.half` is the color of the half that floats. The next
  half makes one mana of that color, or {C} if its color is another one. A half that is left over burns for 1 where unused
  mana burns. A tap for half a mana can't be undone. The AI and the automatic payment tap them in pairs (`halfPairs`).
- **Changeling** and **Mimic** (`COPIERS`): they copy as Clone does, and ask again in each upkeep. Changeling stays green and
  blue, keeps what Auras gave its model, and is sacrificed if no creature of another type can be targeted. Mimic is a blue 2/4
  creature besides whatever it copies.
- **Polymorph**: a copy for as long as the permanent stays. Counters stay on it, and Auras stay if they could go there. If it
  becomes an Aura, the caster chooses where it goes. In any other zone it is its own card again.
- **Fusion** (`meldedOf`, `fusedWith`): the second creature leaves the battlefield without leaving triggers, and the first one
  has all of both. Its second main ability is `secondAbility`, used with `abilityId: 'second'`. Without Fusion they come apart:
  Auras, damage and later counters stay on the first one. If the creature itself leaves, both cards go where it goes.
- **Stunt Double** (`standsInFor`): the creature from the hand takes over attack, block and spells aimed at the first one, if it
  is able to. At the end step it is sacrificed and the first one returns untapped. If it is gone before that, the first one and its
  Auras go to the graveyard.
- **Enqueue** (`waitsInLine`): each player orders their cards other than lands and instants once, the active player first. Only
  the first of them can be cast. New cards go to the end, and hands are open.
- **Elric's Oath** (`paysInPermanents`): life goes to 0, that many cards are drawn, and each damage costs one permanent that isn't
  a token. A player who has too few loses. There is no life gain, no hand limit, and no loss for having no life.
- **Spectral Chaos** (`tradedPlaces`): everything in the duel changes sides, except what belongs to the people: the stakes, the
  bonuses from the map and the castle or dungeon rule. Then the turn ends, and the next one is the caster's.

---

# 9. Keyword System

keywords.js defines reusable mechanical primitives:

Examples:
- flying
- trample
- first strike
- haste

## Rules:
- Keywords are stateless definitions
- Keywords are interpreted by DuelCore during resolution
- Keywords do not contain logic that mutates state directly

---

# 10. Card System

cards.js defines immutable card templates:

Each card contains:
- cost
- type
- power/toughness (if applicable)
- keyword references
- effect definitions

Cards are instantiated into gameplay objects by DuelCore.

---

# 11. Engine Bridge System (React Integration)

## 11.1 useDuel.js Role

useDuel.js is a **pure adapter layer**.

It:
- subscribes to DuelCore state updates
- dispatches player actions to DuelCore
- provides UI-friendly state access

It must NOT:
- resolve rules
- calculate outcomes
- store authoritative state

## 11.2 Additional UI Adapter Hooks

Thin hooks that live alongside `useDuel.js` and share its constraints (no rules resolution, no state mutation):

| Hook | File | Purpose |
|------|------|---------|
| `useDuelController` | `src/hooks/useDuelController.ts` | Shared orchestration hook for both duel screens. Owns the AI loop (including `applyAiActionsWithPriority`), three priority-window effects, sandbox escape hatch, game-over timer, and mulligan state. Both `DuelScreen` and `DuelScreenMobile` delegate all orchestration here. Accepts optional `aiSpeed` parameter (default 800ms; desktop passes `tweaks.aiSpeed`). |
| `usePhaseAdvance` | `src/hooks/usePhaseAdvance.ts` | Encapsulates the priority-window suppression heuristic (skip window when no instant/activated ability is available). Returns a stable `requestPhaseAdvance` callback. Called internally by `useDuelController`. |
| `useMedia` | `src/hooks/useMedia.ts` | Generic `matchMedia` wrapper with SSR guard. Returns a boolean that updates on viewport change. Used by `OverworldGame` to gate `DuelScreenMobile` at ≤ 640px. |
<!-- corrected: file is .ts not .js; implementation uses matchMedia not ResizeObserver; breakpoint is 640px not 768px -->
| `useIsMobile` | `src/hooks/useIsMobile.ts` | `matchMedia`-based breakpoint detector (≤ 640px). Returns `true` when viewport width ≤ 640 px; updates on resize. Used for presentation sizing only — no game logic. |
| `useFlash` | `src/hooks/useFlash.ts` | Tracks a `Set<string>` of card iids to flash; clears after configurable duration (default 200 ms). |
| `useKeyboardShortcuts` | `src/hooks/useKeyboardShortcuts.ts` | Binds Space (pass priority), Enter (end turn), Escape (cancel), and digit keys (quick-cast) to provided handler callbacks. No-ops when an INPUT or TEXTAREA is focused. |
| `useTweaks` | `src/hooks/useTweaks.ts` | Manages dev-tweak values (arrow style, `aiSpeed`). `readAiSpeedParam()` parses `?aiSpeed=` from the URL; default is **400 ms** when the param is absent. |
| `usePersistence` | `src/hooks/usePersistence.ts` | Writes the full duel GameState to `localStorage` key `shandalar:duel` on every state change (write-only; key is never read back). See OPEN DESIGN QUESTION in Section 21. |

#### Battlefield Click Routing

`handleBfClick(card)` in `useDuelController.ts` is the single shared handler for all battlefield
card clicks during combat phases. Both `DuelScreen` and `DuelScreenMobile` delegate to it before
applying any screen-local logic.

**Routing order:**

1. **COMBAT_BLOCKERS** (`s.active !== 'p'`): two-click flow. First click on a player creature sets
   `pendingBlockerIid`. Second click on an attacking opponent creature dispatches `DECLARE_BLOCKER`
   and clears `pendingBlockerIid`. `pendingBlockerIid` is isolated from `s.selTgt` — do not use
   `selTgt` as a blocker vessel.
2. **COMBAT_ATTACKERS** (`s.active === 'p'`): click on a player creature toggles attacker
   declaration via `declareAttacker`.
3. **All other clicks**: `handleBfClick` returns `false`; the screen component handles the
   interaction (mana taps, ability activation, spell targeting).

Do not add combat click logic to `DuelScreen.tsx` or `DuelScreenMobile.tsx`.

### 11.2.1 Blocker Declaration Routing (post-B32)

The defender (non-active player) always declares blockers. Because `s.active` is the
attacking player's side:

- **AI attacks** (`active === 'o'`): player is defender. `handleBfClick` enables the
  two-click blocker flow (`pendingBlockerIid`). Desktop `ActionBar` shows "Done Blocking"
  when `phase === COMBAT_BLOCKERS && !isPlayerTurn`. Mobile `ActionBar` shows its blocker
  UI when `phase === COMBAT_BLOCKERS && !isPlayerTurn`. Clicking "Done Blocking" calls
  `advancePhase()` directly.

- **Player attacks** (`active === 'p'`): AI is defender. The AI main loop's outer guard
  (`s.active !== 'o'`) bails, preventing any AI action during COMBAT_BLOCKERS on the
  player's turn. The player clicks "End Turn" (enabled when `isPlayerTurn === true`) to
  advance past blockers.

The AI main loop guard in `useDuelController.ts` retains the COMBAT_BLOCKERS bail:
```typescript
if (s.phase === 'COMBAT_BLOCKERS') return;
```
This prevents the AI from calling `requestPhaseAdvance` during blocker declaration when
`active === 'o'`. The "Done Blocking" button (not the AI loop) is the mechanism that
advances the phase. Removing this bail would race the AI past the blocker window.

### 11.3 UI/Overworld -- Controller and Layout Split

`useOverworldController` (`src/hooks/useOverworldController.js`) is the shared
orchestration hook for both overworld layouts. It owns all state, movement
callbacks, encounter dispatching, duel bridging, dungeon progression, and
viewport computation. It accepts `isCompactMobile: boolean` from the shell
component and uses it to compute viewport dimensions.

**Viewport computation (mobile <= 640px):**
- `viewW = 14`, `viewH = 16` (portrait-optimised: taller than wide)
- `tileSize` = largest integer fitting `(innerHeight - 68) / 16` and `(innerWidth - 8) / 14`, clamped min 16px
- 68px chrome = 44px topbar + 24px tile strip

**Viewport computation (desktop > 640px):**
- `viewW = VIEW_W (22)`, `viewH = VIEW_H (14)`, `tileSize = 34` (unchanged)

`OverworldGame.jsx` snapshots the breakpoint at mount into `overworldIsCompact`
(same pattern as `duelScreenIsCompact`) to prevent layout component swaps on
orientation change. The live `isCompactMobile` value from `useMedia` feeds only
the controller's viewport `useMemo`.

`WorldMap` (`src/ui/overworld/WorldMap.jsx`) accepts an optional `tileSize` prop (default `34`). All grid template dimensions, tile element sizes, canvas dimensions, and empty-tile placeholders are derived from this prop so the grid scales uniformly.

---

# 12. Determinism System

All gameplay must be fully deterministic:

- All randomness derived from rngSeed
- No Math.random usage in gameplay systems
- AI decisions must be reproducible
- Map generation must be reproducible

---

# 13. System Authority Hierarchy

In order of precedence:

1. DuelCore.js (absolute authority)
2. SYSTEMS.md (design truth)
3. rulesets.js (mode modifiers)
4. keywords.js (mechanic definitions)
5. cards.js (static data)
6. UI layer (non-authoritative)

---

# 14. Anti-Drift Rules

The following are forbidden outside DuelCore:

- mutating GameState
- resolving combat outcomes
- advancing turn state
- executing stack logic

The following are forbidden in AI.js:

- state mutation
- rule enforcement
- outcome resolution

The following are forbidden in UI:

- gameplay simulation
- deterministic logic execution

---

# 15. Non-Goals

This system does NOT define:
- UI layout or styling
- narrative content
- visual effects
- audio design
- player emotional design

---

# 16. Scryfall Art Integration System

## 16.1 Purpose

Fetches real card artwork from the Scryfall API and displays it in card UI components. This is a **pure presentation enhancement** — it has no effect on game state, rules, or determinism.

---

## 16.2 System Files

```
/src/utils/scryfallArt.js   — fetch + cache utility (no React)
/src/utils/useCardArt.js    — React hook wrapping the utility
```

`CardArtDisplay` (defined inline in `Card.jsx`) is the rendering component that consumes the hook.

---

## 16.3 Art Resolution Priority

For each card name, the system queries Scryfall in this order:

1. **Classic-set search** — oldest printing from Alpha (lea), Beta (leb), Unlimited (2ed), Revised (3ed), or 4th Edition (4ed), sorted by release date ascending.
2. **Named fallback** — if no classic printing exists, `cards/named?exact=` returns whatever printing Scryfall has on file.

`image_uris.art_crop` is extracted from the result. For double-faced cards where `image_uris` is absent, `card_faces[0].image_uris.art_crop` is used instead.

---

## 16.4 Cache Behaviour

A module-level `Map` (`cardName → { url, status }`) persists for the lifetime of the browser session.

- `status: 'resolved'` — a valid art URL was found; returned immediately on all subsequent calls.
- `status: 'error'` — the fetch or parse failed; the card is never retried this session.

This guarantees at most one Scryfall request per unique card name per session, keeping usage well within Scryfall's 10 req/sec rate limit.

---

## 16.5 Failure & Fallback Rules

- Any network error, non-OK HTTP status, or missing `image_uris` field → `null` is returned and the error status is cached.
- Malformed JSON or missing expected fields → `console.error` logs the card name and raw response, then `null` is returned.
- The UI falls back to the emoji icon (`CARD_ICON`) at reduced opacity during loading and on any failure.
- **Zero crashes on network failure.** The game renders and plays normally without art.

---

## 16.6 System Constraints

- No game logic. No state mutation. No interaction with DuelCore, reducers, or any engine file.
- The `<img>` element in `CardArtDisplay` does not use `position: absolute` — existing absolutely-positioned overlays (damage badge, summoning sick, ACT button) remain on top via their existing z-ordering.
- No loading spinners or skeleton frames — the emoji at reduced opacity (0.3) is the only loading indicator.

---

# 9. Dungeon System

## 9.1 Authority
DungeonGenerator.js owns dungeon layout generation.
OverworldGame.jsx owns dungeon runtime state (playerPos, entity defeated/collected flags).
DungeonMap.jsx is presentation only.

## 9.2 State Lifecycle
- Dungeon state created on enter; discarded on exit.
- Player HP and gold persist bidirectionally (overworld → dungeon → overworld).
- Cards gained from treasure go directly to binder (not deck).
- No dungeon state survives exit. Re-entering a dungeon tile generates a new dungeon.

## 9.3 Line of Sight
- Raycast from playerPos using Bresenham's line algorithm.
- Any FLOOR or CORRIDOR tile with an unobstructed ray (no WALL tile crossed) becomes revealed.
- Revealed state is permanent for the duration of the dungeon instance.

## 9.4 Entity Rules
- Enemies are stationary. They do not move.
- Stepping onto an enemy tile triggers a duel via the existing DuelScreen bridge (context: `dungeon_entity`).
- Winning the duel returns the player to the dungeon map; the enemy entity is marked defeated.
- Losing the duel applies the standard overworld soft-permadeath rule (HP → 1, ante card lost)
  and ejects the player from the dungeon (dungeonScreen → null).
- Treasure is collected automatically on tile entry; TreasureModal shows the result.
- Exit tile is always in the final generated room.

## 9.5 Dungeon Modifier
Each dungeon has one rule, drawn when the map is made (`tile.dungeonData.mod`). It holds for **both players in every
duel in that dungeon**, and nowhere else. `state.dungeonMod` is its id, and `DuelCore.js` applies it.

| Id | Name | Effect |
|---|---|---|
| `SILENCE` | Silence | Nobody can cast instants. Abilities can still be activated, and triggers happen as usual. |
| `OVERLOAD` | Overload | Each spell costs {1} less, but never less than one mana in total. Only generic mana gets less, X included. A spell that is free stays free. This comes after Gloom's tax and other discounts. Abilities cost the same. |
| `TWILIGHT` | Eternal Twilight | Nobody can attack during the first six turns of the duel, which are three for each player. Extra turns count. |
| `MANA_SURGE` | Mana Surge | {C} for the active player as their first main phase begins, also in the very first turn. It is gone with the phase like any mana, but doesn't burn. If other colorless mana is left as well, one of it doesn't burn. |
| `CURSED_GROUND` | Cursed Ground | Each creature enters with a -1/-1 counter, unless its toughness would drop to 0 or less. This goes for tokens, copies, face-down creatures and creatures that come back from a graveyard. A creature with a choice about what it is (Clone, Primal Clay, Shapeshifter) gets it after the choice. A permanent that becomes a creature later doesn't get one. |
| `POWER_STRUGGLE` | Power Struggle | As if the enchantment Power Struggle were always out, on nobody's side. In each upkeep, the active player exchanges a random artifact, creature or land of theirs for a random permanent of the opponent's that shares one of those types. It is a trigger that resolves after the other upkeep triggers, and its source is blue. If the first pick has no match, nothing is exchanged. If no type is on both sides, it doesn't trigger. Cards that leave the battlefield go to their owner. |

- The names and texts are in `DUNGEON_MODIFIERS` in `MapGenerator.js`. `dungeonRule` looks them up by id, because saved
  maps still have older texts.
- The game within the game of Shahrazad is played without the rule, as with castles.
- The web game doesn't pass the rule to its duels.

---

# 17. Triggered Ability Pipeline

The Triggered Ability Pipeline is the deterministic system responsible for detecting, ordering, and resolving all triggered abilities in the game. It operates entirely within the reducer-driven game state (DuelCore.js) and must not rely on timing, async behavior, or external I/O.

This system is event-driven and processes triggers as a consequence of explicit game state transitions.

---

## 17.1 Data Model

Cards that possess triggered abilities MUST declare them explicitly in their static definition.

**Card Object Requirements:**

Each card MAY include:

```js
triggeredAbilities: [
  {
    id: string,
    trigger: TriggerDefinition,
    condition?: ConditionDefinition,
    effect: EffectDefinition,
    optional?: boolean,
    requiresChoice?: boolean
  }
]
```

**TriggerDefinition:**

```js
{
  event: EventType,
  scope?: "self" | "controller" | "global",
  source?: "self" | "any" | "controlled"
}
```

**ConditionDefinition (optional):**
Declarative constraints evaluated at trigger time (e.g., "was dealt damage by this source this turn").

**EffectDefinition:**
Declarative description of state mutation (resolved later via effect executor).

**State Tracking Requirements:**

To support abilities like Sengir Vampire, the engine MUST maintain turn-scoped metadata:

```js
turnState: {
  damageLog: [
    {
      sourceId: CardID,
      targetId: CardID,
      amount: number,
      turnId: number
    }
  ]
}
```

This log MUST persist until end-of-turn cleanup.

---

## 17.2 Trigger Registration

The system does NOT use runtime listeners. Instead, triggers are evaluated deterministically whenever an event is emitted.

**Event Emission Contract:**

All state transitions that may produce triggers MUST emit a structured event:

```js
event: {
  type: EventType,
  payload: {...},
  gameStateSnapshot: reference
}
```

**Trigger Evaluation Process:**

Upon event emission:

1. Scan all cards in all relevant zones (battlefield minimum)
1. For each `triggeredAbilities` entry:
- Match `event.type` with `trigger.event`
- Validate `scope` and `source`
- Evaluate `condition` (if present)
1. If valid, enqueue a Trigger Instance into the Trigger Queue

**Trigger Instance Shape:**

```js
{
  triggerId: string,
  sourceCardId: CardID,
  controller: PlayerID,
  eventPayload: object,
  timestamp: integer
}
```

---

## 17.3 Supported Event Types

### 17.3.1 ON_DAMAGE_DEALT

Emitted whenever damage is successfully assigned and applied.

Payload: `{ sourceId, targetId, amount, combat: boolean }`

Used by: Sengir Vampire (tracking condition only)

Emitted for the damage that is left after everything that prevents or redirects it, by `hurt()` for a player and by `strike()` for a creature
in combat. The amount is what was really dealt, and without any there is no event. Losing life (`loseLife()`) isn't damage.

### 17.3.2 ON_CREATURE_DIES

Emitted when a creature moves from battlefield to graveyard, whether by damage, destroyed or sacrificed.
`zMove()` emits it, so no caller has to. A creature that is exiled instead doesn't die.

Payload: `{ cardId, previousController: PlayerID, blockingId, blockedByIds }`

Used by: Sengir Vampire, Soul Net, Abu Ja'far, Rukh Egg, Onulet, Cyclopean Mummy, Personal Incarnation

### 17.3.3 ON_UPKEEP_START

Emitted at the beginning of each player's upkeep step.

Payload: `{ activePlayer: PlayerID }`

Used by: Force of Nature

### 17.3.4 ON_BLOCK_DECLARED

Emitted during combat when blockers are declared.

Payload: `{ attackerId, blockerId }`

Used by: Protection enforcement (validation phase)

### 17.3.5 ON_ATTACKS_DECLARED

Emitted once when the active player commits attackers, at the transition out of
`PHASE.COMBAT_ATTACKERS` (the same boundary the B14 skip logic uses to count
declared attackers). Not emitted when zero attackers were declared.

Payload: `{ attackerIids: CardID[], attackingPlayer: PlayerID }`

`trigger.scope: 'self'` is NOT usable with this event (that scope value only
resolves against `dyingCardId`, which is `ON_CREATURE_DIES`-specific). Cards that
need "whenever this creature attacks" must use `condition: { type: 'selfIsAttacker' }`,
which checks `payload.attackerIids.includes(card.iid)`.

Used by: Cave People, Hasran Ogress.

### 17.3.6 ON_SPELL_CAST

Emitted in the `CAST_SPELL` reducer after the spell is legally placed on the
stack (not at resolution). Fires for both players' spells.

Payload: `{ casterId: PlayerID, cardIid: CardID, cardType: string, isArtifact: boolean, isCreature: boolean, colors: string[] }`

`colors` splits the card's single-string `color` field (e.g. `"UB"` for
multicolor) into an array so `condition: { type: 'spellColorIncludes', color: 'B' }`
can test membership. `condition: { type: 'spellIsArtifact' }` and
`condition: { type: 'opponentCastArtifactSpell' }` (artifact spell AND
`payload.casterId !== card.controller`) are also supported.

Used by: Citanul Druid, Throne of Bone, Urza's Chalice.

### 17.3.7 ON_PERMANENT_LEAVES_BF

A generic leaves-the-battlefield event. `zMove()` (`src/engine/DuelCore.js`) is
the single choke point for every battlefield -> graveyard/exile/hand move, so
this event is emitted from inside `zMove()` itself whenever the origin zone is
`'bf'` and the destination zone is not `'bf'` (control changes, which move
bf -> bf, do not emit it). This covers lands, artifacts, enchantments, and
creatures in one shot -- no per-card-effect call sites needed.

**Fires alongside `ON_CREATURE_DIES`, not instead of it.** `zMove()` emits it right
after this event for a creature that goes to the graveyard.

Payload: `{ cardIid: CardID, previousController: PlayerID, wasLand: boolean, wasArtifact: boolean, wasCreature: boolean, destination: 'gy'|'exile'|'hand' }`

Condition helpers (all require `payload.destination === 'gy'` in addition to
their named check, matching "put into a graveyard" Oracle phrasing):
- `{ type: 'permanentWasLand' }` -- Dingus Egg.
- `{ type: 'ownArtifactLeftBf' }` -- artifact you control died -- Tablet of Epityr.
- `{ type: 'ownArtifactDiedNotSacrificed' }` -- as above, plus the permanent's iid
  is absent from `turnState.sacrificedIids` (see 17.3.7.1) -- Urza's Miter.

Used by: Dingus Egg, Tablet of Epityr, Urza's Miter.

#### 17.3.7.1 Sacrifice tracking (`turnState.sacrificedIids`)

Urza's Miter's Oracle text ("if it wasn't sacrificed") requires distinguishing
a sacrifice from any other graveyard-bound zone change. `turnState.sacrificedIids`
is an array of card iids sacrificed during the current turn, reset at CLEANUP
alongside the other per-turn tracking arrays. It is populated immediately
before the corresponding `zMove(..., "gy")` call at every explicit sacrifice
site: the generic `sac`/`sacArt`/`sacCre` activated-ability cost handling in
`ACTIVATE_ABILITY`, Lord of the Pit's upkeep devour, Ball Lightning's
`sacrificeSelf` end step trigger, the `sacrificeForMana` spell effect, and Ashnod's
Transmogrant's `CONFIRM_TRANSMUTE_SACRIFICE` handler. Marking happens on the
state passed into `zMove()`, so it is already present by the time `zMove()`
emits `ON_PERMANENT_LEAVES_BF`.

### 17.3.8 ON_END_STEP

Emitted at the `next === PHASE.END` block, after the existing beginning-of-end-step
delayed-effect processing (Rakalite return-to-hand).
Unscoped, following the same "single event per turn cycle, `activePlayer` payload"
simplification as `ON_UPKEEP_START` (this engine has one `END` phase per turn, not
a separate end step per player).

Payload: `{ activePlayer: PlayerID }`

Used by: Khabál Ghoul.

---

## 17.4 Trigger Queue and Resolution Order

All valid triggers are added to a centralized Trigger Queue.

### 17.4.1 Queue Behavior

- The queue is processed to completion before advancing game phases
- No new player actions may occur while the queue is non-empty, except as Section 17.4.4 allows

### 17.4.2 Ordering Rules (APNAP)

1. Group triggers by controller
1. AP triggers ordered first, then NAP
1. Within each group, maintain deterministic insertion order

### 17.4.3 Resolution Rules

Each Trigger Instance resolves as follows:

1. Re-validate source existence (if required)
1. Re-check conditions if necessary
1. Execute effect
1. Remove from queue
1. Emit any resulting events (may enqueue new triggers)

### 17.4.4 Triggers on the Stack (`ruleset.triggersOnStack`)

The Godot duel turns this on in `duelHost.js`. Without it, as in the web game, Learn Mode and the AI's own lookahead,
triggers resolve at once as described above.

- Triggers wait in the queue until the action that caused them is done. They then go on the stack, the active player's
  first, so the other player's resolve first. Each is a stack item with `isAbility: true` and `trigger: <instance>`.
- Both players can reply. `RESOLVE_STACK` runs the effect, and only then asks for a choice or a payment.
- A card script with a target (`aim`) chooses it as it goes on the stack (CR 603.3d). If the target is gone or illegal
  when it resolves, it does nothing. A script with a price to pay chooses its target after paying.
- A permanent is on the battlefield before anything that triggers as it enters, and the player gets a round of priority with it
  there (`round` in `duelFlow.js`). Several triggers in a row don't stop the duel each time.
- Tapping for mana, declaring attackers or blockers and forming a band give nobody priority, so a trigger they cause
  waits for the next action. A trigger from paying for a spell goes on the stack above that spell.
- An upkeep ability that would change nothing doesn't go on the stack.
- Damage, life and counters no longer need the source once the trigger is on the stack. A cost to keep a permanent does.
- City of Brass deals its damage as a trigger. In the web game the duel screens deal it.

**Simplification:** these still resolve at once: the coin flips of Mijae Djinn and Ydwen Efreet, Elder Land Wurm, Giant Slug, Siren's Call, Season of the Witch at the end step, Lich, and the "when
... , sacrifice" abilities of Pestilence, Drop of Honey, Goblins of the Flarg, Serendib Djinn and Jihad. "When you control
no Islands" does use the stack, but is only checked at the end of each turn.

---

## 17.5 Upkeep Choice UI Contract (Modal Decisions)

Force of Nature uses a **dedicated upkeep choice path** separate from the general triggered-ability choice path.

### 17.5.1 Upkeep Choice State Shape (`pendingUpkeepChoice`)

```js
pendingUpkeepChoice: {
  cardName: string,
  handlerKey: "forceOfNatureUpkeep",
  options: [
    { id: "PAY_GGGG",    label: "Pay {G}{G}{G}{G}" },
    { id: "TAKE_DAMAGE", label: "Take 8 damage"     }
  ]
}
```

`pendingUpkeepChoice` is set during the UPKEEP phase when the human player controls Force of Nature. AI resolves the same `forceOfNatureUpkeep` case inline without setting this field.

### 17.5.2 Action

Player selection dispatches: `UPKEEP_CHOICE_RESOLVE { choice: "PAY_GGGG" | "TAKE_DAMAGE" }`

- `PAY_GGGG`: deducts 4G from `p.manaPool`; falls back to 8 damage if < 4G available.
- `TAKE_DAMAGE`: calls `hurt(state, 'p', 8, 'Force of Nature')`.
- In both cases `pendingUpkeepChoice` is cleared and the reducer returns the new state.

### 17.5.3 ADVANCE_PHASE Blockade

`ADVANCE_PHASE` returns state unchanged while `pendingUpkeepChoice !== null`. This prevents phase skipping before the player resolves the modal.

### 17.5.4 General Triggered-Ability Choice (RESOLVE_CHOICE)

For triggered abilities with `requiresChoice: true` (not Force of Nature), the general path uses:

```js
pendingChoice: {
  id: string,
  type: "triggered_ability_choice",
  sourceCardId: CardID,
  controller: PlayerID,
  options: [{ id: string, label: string, effect: EffectDefinition }],
  required: true
}
```

Player selection dispatches: `RESOLVE_CHOICE { choiceId, optionId }`. Clears `pendingChoice` and resumes the Trigger Queue.

### 17.5.5 Determinism Requirement

No timers, defaults, or implicit selections allowed. Game cannot advance without explicit input.

---

## 17.6 Protection Enforcement (Combat Integration)

Protection is NOT a triggered ability. It is a static rule enforced at validation points.

### 17.6.1 Definition

Protection from a quality enforces:

- Cannot be targeted by sources of that quality
- Cannot be blocked by creatures of that quality
- Damage from sources of that quality is prevented

A creature may block an attacker that it has protection from. It takes no damage from it. That damage still counts as
assigned to the blocker, so an attacker with trample can't deal it to the player.

### 17.6.2 Enforcement Points

A. **Target Validation** — reject illegal targets before resolution  
B. **Block Declaration** — if `attacker.hasProtectionFrom(blocker.color)`, reject block  
C. **Damage Assignment** — if `target.hasProtectionFrom(source.color)`, prevent damage

### 17.6.3 No Trigger Queue Interaction

Protection is enforced inline. It MUST NOT use the Trigger Queue.

---

## 17.7 Example Mapping

- **Sengir Vampire**: ON_DAMAGE_DEALT → append to `turnState.sengirDamagedIids`; ON_CREATURE_DIES → check `sengirDamagedIids` for `cardId` → enqueue `sengirCounter` trigger → add `P1P1` counter if still on battlefield. **Implementation is card-specific** (checks `card.triggered === 'sengirCounter'`), not a general trigger registry. General registry is deferred.
- **Force of Nature**: upkeep switch case `forceOfNatureUpkeep` → sets `pendingUpkeepChoice` for human player; AI resolves inline. Dispatches `UPKEEP_CHOICE_RESOLVE`.
- **Protection**: enforced during targeting, blocking, and damage; no trigger registration

### damageLog shape

```js
turnState: {
  damageLog: [{ sourceId: string, targetId: string, amount: number, turnId: number }],
  sengirDamagedIids: string[],   // IIDs of creatures Sengir damaged this turn
  powerSurgeUntappedCount: number
}
```

All three fields are cleared / reset at UNTAP (sengirDamagedIids, powerSurgeUntappedCount) or CLEANUP (damageLog).

---

## 17.8 Determinism Guarantees

- All triggers derived from explicit events
- No race conditions or timing dependencies
- Fully reproducible given identical inputs
- Strict phase blocking until all triggers and choices resolve

---

## 17.9 hurt() Damage-Source Meta and Redirection

`hurt(s, who, amt, src = "", meta = null)` in `src/engine/DuelCore.js` optionally
accepts a structured `meta` object describing the damage source, in addition to
the pre-existing display-string `src`. All 81 pre-existing call sites omit `meta`
and are unaffected -- `meta` defaults to `null` and every consumer of it is
optional-chained or null-checked.

### 17.9.1 meta shape

```js
{ sourceIid: CardID, sourceType: 'creature' | 'artifact' | 'spell' | 'ability' | null, combat: boolean, unblocked?: boolean }
```

`sourceType` is the only field consulted by damage tracking or redirection;
`sourceIid` is informational.

### 17.9.2 Call sites that pass meta

- **Combat damage** (`resolveCombat()`): the four `hurt()` calls that deal
  attacker damage to a defending player (unblocked-attacker damage and trample
  overflow, in both the first-strike and regular damage passes) pass
  `{ sourceIid, sourceType: 'creature', combat: true, unblocked }`. `unblocked`
  is `true` only for the `!blockers.length` branch; trample overflow (attacker
  was blocked) passes `unblocked: false`. Lifelink/Spirit Link self-heal calls
  and Wall-of-Dust/Giant-Badger/Murk-Dwellers pump effects are unaffected.
- **Artifact-sourced damage in `resolveEff()`**: a single `srcMeta` is computed
  once per call (`isArt(card) ? { sourceIid: card.iid, sourceType: 'artifact', combat: false } : null`)
  and passed to the `"ping"`, `"damage1"`, `"damage2"`, and `"damage4Any"` cases.
  Because it's keyed off `isArt(card)` rather than a hardcoded card list, any
  future artifact reusing one of these effect keys is automatically tagged;
  non-artifact cards reusing the same keys (Witch Hunter, Prodigal Sorcerer,
  Pirate Ship's `"ping"`) are unaffected since `isArt()` is false for them.
- **Dingus Egg** (`damagePermanentControllerFromArtifact` triggered effect) and
  **Hasran Ogress** (`dealFixedDamageToController` triggered effect) pass meta
  directly at their own new call sites.

**Not tagged (explicit scope limit):** upkeep-switch artifact damage (e.g.
Black Vise) is a separate dispatch path from `resolveEff`/`resolveTriggeredEffect`
and was out of scope for this pass. Reverse Polarity and Martyrs of Korlis will
not see/redirect Black Vise's damage.

### 17.9.3 damageBySourceType tracking (Reverse Polarity)

`turnState.damageBySourceType: { p: { artifact: number, creature: number, ... }, o: {...} }`
is incremented inside `hurt()` whenever `amt > 0` and `meta?.sourceType` is
present, and reset to `{}` at CLEANUP alongside `damageTakenThisTurn`. Reverse
Polarity reads `turnState.damageBySourceType[caster]?.artifact ?? 0`.

Redirected damage (17.9.4) does NOT increment this tracker -- a replacement
effect changes what event occurs, so the player was never actually dealt that
damage (CR 616).

### 17.9.4 damageRedirect hook

Before applying life loss, `hurt()` scans `s[who].bf` for an **untapped**
permanent with a `damageRedirect` flag matching `meta`. If found, the damage is
applied to that permanent as creature damage (`c.damage += amt`) instead of
player life loss, and `checkDeath()` runs immediately so lethal redirected
damage kills the redirect target within the same `hurt()` call.

Two flag shapes are supported (this is a targeted, minimal hook -- not a
general replacement-effect framework):

```js
damageRedirect: { from: 'artifacts' }            // Martyrs of Korlis
damageRedirect: { from: 'unblockedCreatures' }    // Veteran Bodyguard
```

`from: 'artifacts'` matches `meta.sourceType === 'artifact'`. `from: 'unblockedCreatures'`
matches `meta.sourceType === 'creature' && meta.combat && meta.unblocked`. Both
cards' Oracle text reads "as long as this creature is untapped", so the redirect
target is filtered to `!c.tapped` before either shape is checked; a card can opt
out simply by being tapped.

Set directly as a static field on the card-data entry (same pattern as
`lifeFloor`/`preventsDesertDamage`) -- no `triggeredAbilities` registration needed.

---

# 18. Priority Window System

Implements instant-speed interaction at phase transitions. Both players receive a window to cast instants or activate battlefield abilities before the phase advances.

## 18.1 State Shape

Two fields added to GameState (initialized in `buildDuelState`):

| Field | Type | Description |
|-------|------|-------------|
| `priorityWindow` | `boolean` | `true` while a priority window is open |
| `priorityPasser` | `'p' \| 'o' \| null` | which player has already passed this window |

## 18.2 Open/Close/Pass Flow

1. A phase-advance request goes through `requestPhaseAdvance()` (DuelScreen) rather than dispatching `ADVANCE_PHASE` directly.
2. `requestPhaseAdvance()` short-circuits immediately (no-op) if `s.stack.length > 0` — unresolved spells must be resolved before the phase can advance.
3. `requestPhaseAdvance()` performs a smart-suppression check (see 18.4). If suppressed, it dispatches `ADVANCE_PHASE` directly.
4. If not suppressed, it dispatches `OPEN_PRIORITY_WINDOW`. The reducer sets `priorityWindow: true, priorityPasser: null`.
5. Each side passes via `PASS_PRIORITY({ who })`. The reducer records the first passer in `priorityPasser`. When the second distinct side passes, it sets `priorityWindow: false, priorityPasser: null`.
<!-- corrected: effect lives in useDuelController.ts, not DuelScreen directly; extracted per TD-001 resolution -->
6. A `useRef`-guarded `useEffect([s.priorityWindow])` in `useDuelController.ts` detects the `true -> false` transition and calls `resolveStack()` (if items remain) or `advancePhase()` (if stack is empty).

## 18.3 SILENCE Suppression

Superseded 2026-12-27. Silence no longer stops priority windows or upkeep triggers. It only forbids casting instants
(Section 9.5).

## 18.4 Smart Suppression Rule

Before opening a window, `requestPhaseAdvance()` checks:

- Either player's hand contains a card with `type === 'Instant'` or `type === 'Interrupt'`
- Either player's battlefield contains a card with an `activated` property whose `effect` is not in `{ addMana, addManaAny, addMana3Any }`

If neither condition holds for either player, the window is skipped entirely and `ADVANCE_PHASE` fires immediately. This prevents unnecessary pauses when no instant-speed options exist.

## 18.5 ADVANCE_PHASE Blockade

The `ADVANCE_PHASE` reducer case returns state unchanged (with a console warning) under two conditions, checked in order:

1. `s.priorityWindow === true` — a priority decision is still pending.
2. `s.stack.length > 0` — one or more spells are waiting to resolve.

Both conditions must be false before the phase can advance. The `advPhase()` helper function enforces the same stack-length check independently as its first guard, ensuring phase advance is blocked even if called directly rather than through the reducer case.

## 18.6 AI Behavior

<!-- corrected: effect lives in useDuelController.ts, not DuelScreen directly; extracted per TD-001 resolution -->
When `s.priorityWindow` transitions to `true`, a `useEffect([s.priorityWindow, s.active, s.priorityPasser, s.over])` in
`useDuelController.ts` evaluates the AI's options:

1. Search `s.o.hand` for the first card with `type === 'Instant'` and
   `canPay(s.o.mana, c.cost) === true`.
2. If found, dispatch `CAST_SPELL { who: 'o', iid, tgt: 'p', xVal: 1 }`.
3. Always dispatch `PASS_PRIORITY { who: 'o' }` immediately after (no added delay).

The AI casts at most one instant per window. If the AI has no affordable instant, it
passes immediately.

## 18.6b AI Turn — Spell Cast Priority Window

<!-- corrected: stack-length watcher lives in useDuelController.ts, not DuelScreen directly; extracted per TD-001 resolution -->
When the AI casts a spell on its own turn (`active === 'o'`), a separate
`useEffect([s.stack?.length])` in `useDuelController.ts` detects the stack growing from 0 → N and opens a priority
window. This gives the player a chance to respond with instants or interrupts before the
spell resolves. The existing priority-window close → auto-advance path (`priorityWindow
false` transition) then handles `RESOLVE_STACK` and phase advance after both players pass.

**Invariant:** A spell cast by either player must never resolve without offering both
players a priority window first. The `s.stack.length` effect enforces this for AI casts;
`requestPhaseAdvance` → `OPEN_PRIORITY_WINDOW` enforces it for player-initiated phase
advances.

## 18.7 ActionBar Cast Button During Priority Windows

When a priority window is open and the player holds priority, selecting an Instant or Interrupt from hand causes the Cast button in `ActionBar` to appear regardless of the current phase. The Cast Instant button has been removed; the standard ActionBar cast flow handles all speeds.

`ActionBar` condition: `hasSelection && isPlayerTurn && (inMain || (priorityWindowOpen && selectedCard && isInst(selectedCard)))`

- In MAIN_1 or MAIN_2: the Cast button appears for any selected card (sorcery, instant, land).
- In any other phase with a priority window open: the Cast button appears only when the selected card is an Instant or Interrupt.

## 18.8 System Files

<!-- corrected: AI handler, auto-advance effect, and stack-length watcher extracted to useDuelController.ts per TD-001 resolution -->
| File | Role |
|------|------|
| `src/engine/DuelCore.js` | State fields, reducer cases, ADVANCE_PHASE guard |
| `src/hooks/useDuel.js` | `openPriorityWindow`, `passPriority` dispatchers |
| `src/hooks/useDuelController.ts` | Priority window close effect, stack-length watcher, AI priority response, `applyAiActionsWithPriority`, `requestPhaseAdvance` |
| `src/ui/ActionBar/InstantPriorityBar.tsx` | Player priority UI |
| `src/DuelScreen.tsx` | Render only; delegates all orchestration to `useDuelController` |

## 18.10 AI Spell Cast Priority

<!-- corrected: all three AI loop effects extracted to useDuelController.ts per TD-001 resolution; neither DuelScreen.tsx nor DuelScreenMobile.tsx owns these effects directly -->
Both desktop and mobile delegate AI spell cast priority entirely to `useDuelController.ts`. Neither `DuelScreen.tsx` nor `DuelScreenMobile.tsx` owns the AI loop, priority window close effect, or stack-length watcher directly.

### Desktop path (via `useDuelController.ts`)

When the AI casts a sorcery-speed spell during its main phase, `applyAiActionsWithPriority()`
intercepts the AI action array, dispatches tap actions and `CAST_SPELL` as a partial batch,
then calls `openPriorityWindow()`. The `RESOLVE_STACK` that `AI.js` appends is dropped --
the priority window close effect handles resolution once both players pass.

The `hasCast` flag prevents the inner `requestPhaseAdvance()` timer from starting when a
spell was cast. `aiRef.current` is cleared in the priority window close effect, and
`s.stack?.length` is included in the AI loop dependency array so the loop re-runs when
the stack drains after `resolveStack()`.

### Mobile path (via `useDuelController.ts`)

Mobile uses the same `useDuelController.ts` hook. `applyAiActionsWithPriority` is the
single implementation inside the hook; both screens call it identically.

The same three invariants apply:
1. `hasCast` check in the AI loop skips the inner timer when a spell was cast, avoiding
   the race where the timer fires and clears `aiRef.current` while the window is still open.
2. `aiRef.current = false` is set in the priority window close effect (before `resolveStack()`).
3. `s.stack?.length` is in the AI loop dependency array so the loop re-runs when
   the stack drains after `resolveStack()`.

The AI's own priority handler (active !== 'p') passes immediately via 0ms setTimeout,
so on the AI's turn the player sees the window and must click Pass Priority once for the
spell to resolve.

---

## 18.9 ActionBar Turn Guard

`ActionBar` receives three additional props: `isPlayerTurn` (bool), `isWaitingForAI` (bool), and `priorityWindowOpen` (bool).

- **End Turn** is `disabled` when `isPlayerTurn === false`.
- **Pass Priority** is `disabled` when:
  - `isWaitingForAI === true` (priorityWindow open AND `priorityPasser === 'p'`): also relabeled "Waiting..."
  - `!isPlayerTurn && !priorityWindowOpen`: AI turn with no active priority window (nothing for the player to pass)
- **Pass Priority stays enabled** when `!isPlayerTurn && priorityWindowOpen`: the player must still explicitly pass for `'p'` to close an AI-turn priority window (DuelCore's `PASS_PRIORITY` reducer requires both players to pass).
- Cast button is also gated behind `isPlayerTurn` to prevent UI inconsistency.

`requestPhaseAdvance()` (from `usePhaseAdvance`) is shared by both the player UI and the AI loop. The UI guard is in the button `disabled` prop and the `isIdle` keyboard shortcut check — not in `usePhaseAdvance` itself (which must remain unconstrained for the AI loop).

---

# 19. Holy Ground — Landwalk Suppression

Castle modifier for Delenia (White). Implemented as Option B: suppresses all landwalk-type keywords on opponent creatures when the defending player controls Holy Ground.

## 19.1 Implementation Approach

Holy Ground does not use the Trigger Queue. It is enforced statically at two inline evaluation points:

1. **`hasKw(card, keyword, state?)`** — optional third param added. If `keyword` ends in `"WALK"` (e.g. `FORESTWALK`, `ISLANDWALK`, `PLAINSWALK`) and the defending player's battlefield contains a card with `id === "holy_ground"`, the function returns `false` regardless of the card's keyword list.
2. **`canBlockDuel(attacker, blocker, attackerController, blockerController, state?)`** — optional fourth param threads `state` into the LANDWALK blocking-legality check so illegal landwalk-based blocking is also correctly suppressed.

Existing call sites that omit the `state` argument are fully backward-compatible.

## 19.2 Scope

- Suppresses landwalk advantage (cannot be blocked due to landwalk is negated).
- Does NOT grant protection from colors, prevent targeting, or suppress other keywords.
- Applies only when the defending player controls Holy Ground on their battlefield, or in a duel with the Holy Ground
  castle modifier. There Delenia counts as controlling it, so the player's creatures lose landwalk.

## 19.3 System File

| File | Change |
|------|--------|
| `src/engine/DuelCore.js` | `hasKw` + `canBlockDuel` updated with optional `state` param |

---

# 20. Power Surge Upkeep System

Implements the upkeep damage trigger for the Power Surge enchantment. Damage equals the number of untapped lands the active player controlled at the start of their previous upkeep.

## 20.1 State Shape

```js
turnState: {
  powerSurgeUntappedCount: number  // snapshot taken during UNTAP; 0 when Power Surge not in play
}
```

## 20.2 Snapshot and Damage Flow

1. **UNTAP phase**: Before the untap loop runs, if Power Surge is present on either player's battlefield, `turnState.powerSurgeUntappedCount` is set to the count of the active player's currently-untapped lands.
2. **UPKEEP phase**: The `powerSurgeUpkeep` handler reads `turnState.powerSurgeUntappedCount` and calls `hurt(state, controller, count)`. If count is 0, a log entry is added and no damage is dealt.
3. `turnState.powerSurgeUntappedCount` is reset to 0 at the start of each UNTAP phase (whether or not Power Surge is present).

## 20.3 System File

| File | Change |
|------|--------|
| `src/engine/DuelCore.js` | `turnState.powerSurgeUntappedCount` field; UNTAP snapshot logic; UPKEEP handler reads snapshot and calls `hurt()` |

---

# 21. Persistence System

Cross-run unlockables are persisted via `localStorage`. In-run game state is not persisted.

<!-- corrected: usePersistence.ts writes full duel GameState to shandalar:duel on every state change; contradicts the claim above; key is never read back -->
> **OPEN DESIGN QUESTION:** `usePersistence.ts` writes full duel GameState to `localStorage` key `shandalar:duel` on every state change (imported in `DuelScreen.tsx` line 28). This key is never read back. Either (a) document this as an in-run crash-recovery stub and add a read path, or (b) delete `usePersistence.ts` and remove the import. Current behavior contradicts Section 21.1.

## 21.1 Scope

Cross-run unlockables only. In-run state is ephemeral — closing the browser mid-run discards it.

## 21.2 Storage Key

`shandalar_unlockables` in `localStorage`.

## 21.3 Data Shape

```js
{
  magesDefeated:       string[],  // color codes e.g. ["W", "B"]
  powerNineFound:      string[],  // card ids
  arzakonDefeated:     boolean,
  chaosStarterUnlocked: boolean
}
```

In the current implementation, artifact ownership is stored as a flat `{ [id]: boolean }` object keyed by artifact id, merged onto the canonical `OW_ARTS` definitions on load. `OW_ARTS` remains the source of truth for id, name, icon, and description.

## 21.4 Error Handling

All read/write operations are wrapped in `try/catch`. Failure is silent — `console.warn` is the maximum noise level. The game falls back to `OW_ARTS` defaults on any `localStorage` error (quota exceeded, private browsing, malformed JSON).

## 21.5 Implementation

`src/OverworldGame.jsx` — `artifacts` state uses a lazy `useState` initializer that reads from `localStorage` on mount. A `useEffect([artifacts])` writes updated owned flags on every `setArtifacts` call.

## 21.6 System File

<!-- corrected: usePersistence.ts is an additional file writing duel state; undocumented -->
| File | Role |
|------|------|
| `src/OverworldGame.jsx` | Read on mount (lazy initializer); write on every artifact state change |
| `src/hooks/usePersistence.ts` | Writes full duel GameState to `shandalar:duel` on every state change (write-only). See OPEN DESIGN QUESTION above. |

> **OPEN DESIGN QUESTION:** `usePersistence.ts` writes full duel GameState to `localStorage` key `shandalar:duel` on every state change (imported in `DuelScreen.tsx` line 28). This key is never read back. Either (a) document this as an in-run crash-recovery stub and add a read path, or (b) delete `usePersistence.ts` and remove the import. Current behavior contradicts Section 21.1.

---

# Section 22 — Channel Repeatable Mana Action

## 22.1 Overview

Channel is a sorcery that grants the casting player a repeatable mana ability for the rest of the turn: pay 1 life, add 1 {C}. The ability is encoded as a discrete `USE_CHANNEL` action dispatched by the UI or AI, rather than a triggered ability or a passive mana rule.

## 22.2 USE_CHANNEL Action Contract

**Action shape:** `{ type: "USE_CHANNEL", who: "p" | "o" }`

**Preconditions (both must hold; otherwise state is returned unchanged):**
- `state[who].channelActive === true`
- `state[who].life > 1`

**Effect:**
- `life -= 1` (applied via `hurt()` so `lifeAnim: "damage"` fires on the life counter)
- `mana.C += 1`
- Log entry appended: `"${who} pays 1 life to add {C} (Channel)."` (type `"mana"`)

**Cleared at:** `CLEANUP` phase — `channelActive` is set to `false` for both players when `ADVANCE_PHASE` transitions to `CLEANUP`.

## 22.3 UI Contract

The Channel button is rendered in `DuelScreen.tsx` adjacent to the player's Banner (mana pool area) when ALL of the following are true:
- `state.p.channelActive === true`
- `state.active === "p"`
- `state.phase === "MAIN_1" || state.phase === "MAIN_2"`
- `state.p.life > 1`

Clicking dispatches `useChannel()` from `useDuel.js`, which emits `USE_CHANNEL` for `who: "p"`.

## 22.4 AI Behavior

In `planMain` (`AI.js`), after computing available mana and before the spell-selection loop:
1. If `state.o.channelActive && state.o.life > 2`, find the highest-CMC non-land card in hand.
2. Call `buildTapActions` for that spell. If unaffordable, compute `shortfall = max(0, bestSpell.cmc - totalMana)`.
3. Push `min(shortfall, state.o.life - 2)` `USE_CHANNEL` actions to the front of the actions array.
4. Update `virtualState`, `availMana`, and `totalMana` to reflect the extra C mana for subsequent spell planning.

## 22.5 System Files

| File | Role |
|------|------|
| `src/engine/DuelCore.js` | `USE_CHANNEL` reducer case; `case "channel"` sets `channelActive`; CLEANUP clearing |
| `src/hooks/useDuel.js` | `useChannel` dispatcher |
| `src/DuelScreen.tsx` | Channel button (conditional render) |
| `src/engine/AI.js` | Channel greedy top-up in `planMain` |

---

# 23. World Magic Spell System

## 23.1 Authority
MapGenerator.js owns WORLD_MAGICS definitions.
OverworldGame.jsx owns worldMagics[] state and activation logic.
WorldMagicPanel.jsx is presentation only.

## 23.2 Data Shape
Each World Magic in WORLD_MAGICS has:
- id: string (snake_case)
- name: string
- icon: string (emoji)
- type: 'passive' | 'active'
- desc: string
- rarity: 'C' | 'U' | 'R'
- activeCost?: { amuletColor: string, amount: number } | null
- cooldownMoves?: number

## 23.3 Passive Effect Wiring
Passive effects are checked inline at their relevant call site via worldMagics.includes(id).
No event emission — passives are synchronous reads.

## 23.4 Active Effect Wiring
Active effects are triggered via WorldMagicPanel onActivate(id) callback.
Cooldowns are stored in wmCooldowns state (id → movesRemaining) and decremented in doMove.

## 23.5 Acquisition
- Random map event: 3% per step on non-water tiles; only if player does not already own it
- Sage purchase: 150g; only if undiscovered World Magics remain
- No World Magic can be owned in duplicate

---

# 24. Dungeon Visibility (Clue System)

## 24.1 Authority
MapGenerator.js initializes dungeonData.clued = false on all dungeons.
OverworldGame.jsx owns the clue-granting logic.
Tile render is presentation only — reads clued flag.

## 24.2 Visibility Rules
- Unclued dungeon: renders as terrain; walking onto tile has no special effect
- Clued dungeon: shows dungeon icon; walking onto tile opens DungeonModal as normal

## 24.3 Clue Sources
1. Sage tab (25g) — handleSage sets clued = true on a random unclued dungeon
2. Post-duel choice — player selects clue instead of card reward after overworld monster win

## 24.4 Post-Duel Choice Flow
Monster win → compute cardReward + pick random unclued dungeon as dungeonClue →
setPostDuelChoice({cardReward, dungeonClue}) → PostDuelChoiceModal shown →
player chooses → setBinder (card) or setTiles clued=true (clue) → setPostDuelChoice(null)
Gold reward is granted immediately regardless of choice.

---

# 25. City Conquest & Liberation

## 25.1 Authority
OverworldGame.jsx owns conquest state and loss condition check.
MapGenerator.js initializes townData.conquered = false.
TownModal is presentation only.

## 25.2 Conquest Trigger
Mana link event countdown expires → expiredEvents loop marks townData.conquered = true
and sets tile.manaLink = ev.color. Both the manaLink color and conquered flag are
required; manaLink is the color identity, conquered is the service-gate flag.

## 25.3 Loss Condition
useEffect watching tiles: if (conqueredCount / totalTowns >= 0.6) → trigger defeat screen.

## 25.4 Liberation
Entering a conquered town shows Liberate tab instead of normal services.
Liberate fight: tier-3 archetype of conquering color; canFlee = false; no ante.
Win: clears conquered flag, clears manaLink, decrements mana link count.
Loss: no penalty beyond HP loss; town remains conquered.

## 25.5 Context
context = 'liberate' in handleDuelResult is handled before the 'monster' fallback.

---

# 26. Delivery Quest System

## 26.1 Authority
MapGenerator.js generates delivery quest data at map creation time.
OverworldGame.jsx owns activeDelivery state and completeDelivery logic.
TownModal Guild Hall tab is presentation only.

## 26.2 Quest Shape
Delivery quests on townData have conditionType: 'delivery' and additional fields:
- destTownName: string
- item: string
- accepted: boolean
- completed: boolean
- rewardType: 'manalink' | 'gold' | 'card'
- rewardGold: number

## 26.3 Acceptance
Guild Hall onAcceptQuest sets activeDelivery state and marks quest.accepted = true on
source town tile. Only one delivery quest can be active at a time.

## 26.4 Completion
On opening any town modal: if activeDelivery && tile.townData.name === activeDelivery.destTownName
→ completeDelivery() called automatically. No player action required.

## 26.5 Reward Resolution
manalink → increment random alive color mana link count
gold → add rewardGold to player.gold
card → add random non-land card from CARD_DB to binder

## 26.6 HUD Indicator
Active delivery renders a persistent banner in the HUD:
📦 Delivering: [item] → [destTownName]
Cleared when activeDelivery = null.

---

# 27. Enemy Tier System

## 27.1 Tier HP Values
| Tier | Role | HP | Bribeable |
|------|------|-----|-----------|
| 1 | Weak | 10 | Yes |
| 2 | Typical | 14 | Yes |
| 3 | Strong | 18 | Yes |
| 4 (Henchman) | Elite | 24–27 | No |
| Castle Boss | Boss | 38–42 | No |

## 27.2 MONSTER_TABLE
Defined in MapGenerator.js. Tiers 1–3 grouped by biome key (one color/archetype per biome).

Encounter monster selection is **decoupled from terrain**: `pickMonster(tier, rand)`
(MapGenerator.js) returns a tier-appropriate monster from a **random biome list** (uniform
across all five), so the player sees a variety of archetypes/colors everywhere regardless of
the tile they stand on. The biome key is no longer used as a lookup index at encounter time.

Tier (difficulty) is still set at spawn by distance/move count: initial spawns scale tier by
distance from center; spontaneous spawns are tier 1–2; ruin guardians are tier 2. Sprite
appearance follows the chosen archetype (`spriteForMonster` -> `KIND_BY_ARCH`/`COLOR_BY_ARCH`),
not the terrain. `rand` is injected by the caller (overworld uses `Math.random`).

## 27.3 HENCHMAN_TABLE
Defined in MapGenerator.js. One per color. Spawns at moves > 80, ~4% per step.
canFlee: false — henchmen cannot be bribed.
Alive henchmen filtered by magesDefeated before spawn selection.

## 27.4 openEncounterPopup canFlee override
monsterMeta.canFlee takes priority over the default (true) when explicitly set.

## 27.5 Enemy Movement Tick Rate

Enemy AI movement is driven by the RAF loop in `OverworldGame.jsx`. `tickEnemyAI()` is called every `TICK_INTERVAL` frames (not every frame), controlling movement speed without affecting movement distance per step.

| Constant | Value | Effective speed (60 fps) |
|----------|-------|--------------------------|
| `TICK_INTERVAL` | `36` | ~0.6 s per step |

Only `TICK_INTERVAL` controls speed. Movement distance per step, pathfinding logic, and collision detection are independent and must not be changed to adjust speed.

## 27.6 Enemy Grace Period

`graceMoves` prop (number): counts player steps since last overworld entry. Enemy AI tick is suppressed while `graceMoves < GRACE_MOVE_THRESHOLD (3)`. Reset to 0 on every overworld entry event.

- `GRACE_MOVE_THRESHOLD = 3` — exported constant from `src/engine/EnemyAI.js`
- `graceMoves` state lives in `OverworldGame.jsx`; incremented in `doMove` (capped at threshold to prevent unbounded growth), reset to 0 in `handleDuelEnd` and `handleDungeonExit`
- `tickEnemyAI(enemies, playerPos, tiles, TERRAIN, graceMoves)` — 5th parameter; defaults to `GRACE_MOVE_THRESHOLD` (no freeze) when omitted for backwards compatibility
- Applies to all platforms equally (not mobile-only)

---

# 28. MCTS (Monte Carlo Tree Search) AI Module

## 28.1 Authority
src/engine/MCTS.js is read-only with respect to game state.
All state transitions use duelReducer directly.
AI.js calls MCTS.js for high-stakes decisions when budget allows.

## 28.2 Purpose
Provides rollout-based move scoring as a complement to the heuristic AI in AI.js.
Used for candidate move evaluation when the AI has multiple plausible actions.

## 28.3 API
- `rollout(state, depthLimit=20)` — simulates a game from the given state up to depthLimit turns; returns 'p' or 'o' (winner).
- `scoreMoves(state, candidateMoves, budgetMs=800)` — runs UCB1-allocated rollouts for each candidate move within the time budget; returns moves sorted by win rate.
- `getBestMove(state, candidateMoves, budgetMs=800)` — returns the single highest-scoring candidate.

## 28.4 Constraints
- Read-only: no mutation of the passed state. All rollouts operate on deep-copied state.
- Policy play: uses `policyMainAction` (highest-CMC affordable spell, land-first) and `policyAttack` (evasion-aware, avoids suicidal attacks). Blocking retains the existing `randomBlock` heuristic (favorable-trade or life-threat block).
- Board evaluator: `evaluateBoard(s, who)` replaces the old `heuristicWinner`. Scores life delta (*1.5), board power/toughness with evasion weights (flying *1.4, trample *1.1, toughness *0.3) times 2.0, hand size delta (*1.2), and mana development delta (untapped lands + pool) times 0.5. Used at rollout terminal/fallback.
- Budget enforcement: UCB1 bandit allocator — each candidate is seeded with 3 rollouts before UCB1 selects the most promising candidate for each remaining iteration within the time budget. Exploration constant C = sqrt(2).

## 28.5 Known Limitations
- Rollout fidelity is intentionally capped (TD-003 resolved): one cast per main phase (no multi-cast loop), tgt:null (untargeted), immediate RESOLVE_STACK (no in-rollout opponent responses). Multi-cast looping is a future fidelity upgrade.
- Exact-cost tapping via computeTaps uses produces[0] only; dual lands are treated as their first color. Fine for current land pool.
- planMain MCTS call (AI.js:603) passes { type: 'PLAN' } actions not recognized by duelReducer; both candidates evaluate from identical states. That call site's MCTS output is statistically meaningless (deferred fix, not in MCTS.js scope).

---

# 29. cardHandlers.js — Effect Execution Module

## 29.1 Authority
src/engine/cardHandlers.js is imported exclusively by DuelCore.js.
It owns the implementation of individual card effect functions.
DuelCore.js calls handlers; handlers mutate state via pure functions and return new state.

## 29.2 Purpose
Splits card effect logic out of the main DuelCore reducer to keep file size manageable.
Each exported function corresponds to one or more card effect identifiers.

## 29.3 Constraints
- Cannot import from UI files.
- Cannot dispatch actions — returns state directly.
- Must remain deterministic given the same input state.
- All random decisions must use the seeded RNG from state (not Math.random directly).

---

# 30. Mana Tap Undo

## 30.1 State Field

**`manaTapSnapshot`** — `{ pBfTapped: [{iid, tapped}], pMana: ManaPool } | null`

Snapshot of player battlefield tap states and mana pool taken immediately before the first player mana tap of the turn. Cleared when a spell is cast, when the phase advances, or when `UNDO_MANA_TAPS` is dispatched. `null` = undo unavailable.

## 30.2 UNDO_MANA_TAPS Action

- **Who:** Player only (p)
- **Preconditions:** `manaTapSnapshot !== null`, stack is empty. The Undo Mana Taps button is visible whenever `state.active === 'p'`, `state.stack.length === 0`, and `state.manaTapSnapshot !== null`. It is not restricted to main phases.
- **Effect:** Restores `p.bf` tapped states and `p.mana` from `manaTapSnapshot`; clears `manaTapSnapshot`
- **Purpose:** Allows the player to un-tap mana sources tapped this turn (before or after casting a spell, as long as the stack has drained)

## 30.3 Snapshot Lifecycle

- Taken on the first `TAP_LAND` or `TAP_ART_MANA` action by the player when `stack.length === 0` (stack must be empty; replaces the old `spellsThisTurn === 0` guard)
- Also taken by `ACTIVATE_ABILITY` `addMana3Any` (Black Lotus) at tap time, before the color picker opens
- Cleared by: `CAST_SPELL`, `ADVANCE_PHASE`, `CLEANUP` phase entry, `UNDO_MANA_TAPS`, `CHOOSE_LOTUS_COLOR`, or `CANCEL_LOTUS`
- A new snapshot is taken after any spell resolves and drains the stack to zero, enabling undo for subsequent taps
- AI taps (`action.who === 'o'`) never create or affect the snapshot
- `UNDO_MANA_TAPS` is blocked (returns state unchanged) when `pendingLotus === true`; `CANCEL_LOTUS` owns rollback in that window

## 30.4 Black Lotus Activation Flow

| Action | Effect on Lotus | Effect on manaTapSnapshot |
|---|---|---|
| `ACTIVATE_ABILITY` (addMana3Any) | Taps card; sets `pendingLotus`, `pendingLotusIid` | Created (if null) |
| `CHOOSE_LOTUS_COLOR` | Sacrifices via zMove; clears `pendingLotus` | Cleared (set to null) |
| `CANCEL_LOTUS` | Untaps card; clears `pendingLotus` | Cleared (set to null) |
| `UNDO_MANA_TAPS` | Blocked while `pendingLotus === true` | Unchanged |

---

# 32. Lord Effect System (Continuous Static Abilities)

## Description
Lord effects (Goblin King, Crusade, Bad Moon) are continuous static abilities evaluated
at read time via `getPow`/`getTou`/`hasKw`, not one-time state mutations.

## State Shape
No new state fields. Lords are identified by `effect: "lordEffect"` or legacy
`effect: "globalPump"` on battlefield permanents.

## Matching Rules
- Color targets (`"white"`, `"black"`, etc.): match `card.color` via COLOR_MAP (`white` -> `W`, etc.)
- Subtype targets (`"goblin"`, etc.): match `card.subtype` via lowercase word split
- Lords do not affect themselves (iid guard)
- Multiple lords of the same type stack additively

## Keyword Grants
Lords may grant keywords via `lordKeywords: string[]` on the card data.
`hasKw()` reads this layer last, after `enchantments[]` and `eotBuffs[]`.

## Ability Grants
A lord may give an activated ability with `lordAbility: { cost, effect, description }` (Zombie Master).
`computeCharacteristics` returns it as `givenAbility`, and `recomputeTypeEffects` puts it on the permanent
whenever something enters or leaves the battlefield:
- as `activated`, marked `fromLord`, if the permanent has no `activated` of its own
- else as `lordAbilityGiven`, which `ACTIVATE_ABILITY` uses when `abilityId` is its `id`
- not at all if the permanent's own ability has the same cost and effect

It goes when the lord goes, and with a card that leaves the battlefield. `ownAbility(card)` is what the
permanent has without a lord.
- SIMPLIFICATION: only one ability can be given at a time, because only one card gives any.
- SIMPLIFICATION: the web game doesn't offer `lordAbilityGiven`, so Boris Devilboon and Scavenging Ghoul keep only
  their own ability there.
- The AI pays for the regeneration that Zombie Master gives (Section 6.6).

## Landwalk Evaluation
All landwalk checks in `canBlockDuel` use specific keyword IDs (MOUNTAINWALK, FORESTWALK, etc.)
with `land.subtype?.toLowerCase().includes(type)` matching to correctly handle dual lands.
Dual lands must have `subtype` set (e.g. `"Island Mountain"` for Volcanic Island).

---

# 31. Test Infrastructure

## 31.1 Shared Factory Module

Shared test factories live in `src/engine/__tests__/_factory.js`.
All `__tests__` files and scenario files import from this module.
Do not duplicate `makePlayerState`, `makeState`, `makeCreature`, `makeLand`, or `makeSpell` in individual test files.

Exported factories:
- `makePlayerState(overrides = {})` -- default 20-life player with empty zones and zero mana
- `makeState(overrides = {})` -- minimal valid GameState; defaults to `PHASE.MAIN_1`, active `'p'`, turn 1
- `makeCreature(iid, overrides = {})` -- 2/2 Green Grizzly Bears, controller `'o'`
- `makeLand(iid, overrides = {})` -- Forest, produces G, controller `'p'`
- `makeSpell(iid, overrides = {})` -- Lightning Bolt, Instant, Red, cmc 1, controller `'p'`

## 31.2 Scenario Tests

Scenario-based regression tests live in `tests/scenarios/`.
Each file covers exactly one bug or feature. Use `tests/scenarios/_template.test.js` as a starting point.
Both the `__tests__` files and `tests/scenarios/` files import factories from the same shared module.

---

## 31.3 Web sandbox

The Playwright specs of the web version were removed on 2026-12-28, as were the tests of Learn Mode. The sandbox they
used is still there. `?duel=sandbox` loads `public/sandbox-decklist.txt` at runtime and is completely inert in
normal builds -- no URL param, no sandbox behaviour. The `?aiSpeed=<ms>` param overrides the initial value of
`tweaks.aiSpeed` (`readAiSpeedParam()` in `useTweaks.ts`, 400 ms without it).

`window.__duelDispatch` and `window.__duelState` are exposed only when
`config.sandbox === true`. They are cleaned up on unmount.

`SANDBOX_FORCE_HAND` is the only engine action added for sandbox purposes. It
moves named card iids from `p.lib` into `p.hand` with no game rules evaluated.
It lives in `DuelCore.js` `duelReducer` and is the only permitted engine touch in
this feature set. Hand size limits are not enforced for this action.
`SANDBOX_FORCE_HAND` appends to the target player's hand; it does not replace
it. To test stack/priority-window behavior involving a specific AI spell,
dispatch CAST_SPELL with `who: 'o'` directly after injecting the card rather
than relying on the AI planner loop to select and cast it.

`data-testid` attributes exist on: ActionBar buttons, Hand cards, PhaseBar pills,
and the DuelScreen wrapper. They carry no runtime overhead.

---

# 33. Difficulty System

## 33.1 Overview

Difficulty is selected at game start and stored in `startConfig.difficulty` (string key of `DIFFICULTIES`). It is read-only for the duration of the campaign.

Source of truth: `src/data/difficulties.js`

## 33.2 Player life

`difficulty.startingLife` sets both overworld HP and duel starting life. Color choice does not affect life totals. Mana links can increase max/current HP above this base.

## 33.3 Enemy duel life

Enemy duel life = `difficulty.tierLife[tier - 1]`. Tier is 1-3 and is set at enemy spawn time in `MapGenerator.js`. The `hp` field on `MONSTER_TABLE` entries is legacy display only.

## 33.4 Boss life

Boss duel life = `difficulty.bossBase + (magesDefeated.length x difficulty.bossPerKill)`. Computed at encounter open time using current `magesDefeated` array length. Arzakon (fought after all 5 mages) receives the full 5-stack bonus.

## 33.5 Starting deck generation

`generateStartingDeck(primaryColor, difficultyId, seed)` in `difficulties.js` produces a randomized deck. Color distribution follows `difficulty.colorWeights`. Of each color's spells, 55% are creatures that can attack (walls and 0-power creatures don't count), and at least two thirds of those cost 3 or less. A card that is swapped out (Section 34.9) is replaced by one with the same role. Card draw is weighted by rarity (C: 10, U: 4, R: 1) with an off-color multiplier per difficulty. About 10% of the spells are colorless artifacts, which take the place of spells that aren't creatures. Colorless artifacts are eligible at all difficulties but treated as one rarity step up; rare artifacts are excluded. Land count targets ~42.5% of deck size with per-difficulty variance. Land color split is proportional to spell color counts with per-difficulty shift variance.

---

## Known Technical Debt

### TD-001: Duplicated AI priority logic across DuelScreen.tsx and DuelScreenMobile.tsx

DuelScreenMobile.tsx contained its own hand-rolled AI priority window handler that
dispatched CAST_SPELL directly rather than delegating to aiDecide(). This was partially
fixed in Sprint 7 (universal stack prompt) -- the priority window handler now delegates
to aiDecide() in both files.

However, both files still own separate copies of:
- Priority window close useEffect
- Stack-length watcher useEffect
- AI loop useEffect

**Resolved (Sprint 8):** All three effects, plus the sandbox escape hatch, game-over timer,
and mulligan state, have been extracted into `src/hooks/useDuelController.ts`. Both
`DuelScreen.tsx` and `DuelScreenMobile.tsx` now delegate entirely to this hook. The mobile
AI loop bug (calling `applyAiActions` with the full action list instead of slicing at
`CAST_SPELL`) is fixed — `applyAiActionsWithPriority` is the single implementation inside
the hook.

---

### TD-002: MCTS plan selection uses unrecognized action type — RESOLVED

**Was:** `planMain` wrapped candidate plans as `{ type: 'PLAN', actions }` objects.
`duelReducer` does not recognize `PLAN`; rollouts evaluated from identical states;
MCTS output was statistically meaningless for KARAG.

**Fix (applied):** `scoreMoves` in `MCTS.js` now accepts an optional `nextState` field
on candidate objects. When present, it is used as the rollout start state directly,
bypassing `duelReducer`. `planMain` now passes `nextState: primaryVirtual` and
`nextState: altVirtual` so each plan's rollout begins from the correct post-plan
position. The `planAttack` call site is unaffected (it passes valid engine action types
with no `nextState` field).

---

### TD-003: MCTS rollout pass-fest — rollout never taps lands — RESOLVED

`policyMainAction` now builds `available` mana (pool + untapped-land production) to
correctly filter castable spells. `stepOnce` calls `computeTaps()` to dispatch exact-cost
`TAP_LAND` actions before each `CAST_SPELL`, then drains the stack with `RESOLVE_STACK`.

**Residual note (not a bug):** Rollout fidelity is intentionally capped for speed:
one cast per main phase (no multi-cast loop), `tgt: null` (untargeted), immediate
`RESOLVE_STACK` (no in-rollout opponent responses). Multi-cast looping is a future
fidelity upgrade, not a bug fix.

---

# 18. Layer System

## 18.1 Purpose

`src/engine/layers.js` is the single authority for computing a permanent's
characteristics. It applies continuous effects in CR 613 layer order.
`getPow`, `getTou`, and `hasKw` in DuelCore.js are thin wrappers that call
`computeCharacteristics(card, state)`.

## 18.2 Layer Order

| Layer | What it changes |
|-------|----------------|
| 4 | Card types and subtypes |
| 5 | Color |
| 6 | Keywords and protection (add/remove) |
| 7a | CDA power/toughness (e.g. Plague Rats, Keldon Warlord) |
| 7b | Set power/toughness to a specific value (e.g. Sorceress Queen) |
| 7c | Modify power/toughness by delta (counters, auras, lord effects, eotBuffs) |
| 7d | Switch power and toughness |

## 18.3 Timestamp

Permanents receive an `enterTs` integer when they enter the battlefield via `zMove`.
`layerClock` on GameState is a monotonic counter that provides this value.
Within each layer, effects are applied in ascending `enterTs` order.
Permanents that enter via `RESOLVE_STACK` receive `enterTs: undefined`, which
defaults to 0 in the layer engine.

## 18.4 Adding New Layer Effects

To implement a card that modifies characteristics:

1. For static aura effects: add `layerDef` to the `mod` object in the aura's
   card definition in `cards.js`.
2. For static enchantment/permanent effects: add `layerDef` directly to the
   card definition.
3. For temporary effects from spell resolution: push a `{ layerDef: {...} }`
   entry to the target permanent's `eotBuffs` in the DuelCore action handler.
4. The `computeCharacteristics` function picks up all three sources automatically.

## 18.5 Constraints

- `layers.js` is a pure module: no GameState mutation, no side effects.
- `layers.js` imports `isLand`, `isCre`, `isArt` from `DuelCore.js` (circular import, safe).
- `DuelCore.js` imports `computeCharacteristics` from `layers.js`.
- No other file imports from `layers.js` directly; go through `getPow`/`getTou`/`hasKw`.

## 18.6 Layer 1 — Copiable-Values Snapshot (`applyPermanentCopy`)

Layer 1 (copy effects) is handled at resolution time in `DuelCore.js`, not as a continuous
pass in `computeCharacteristics`. The mechanism is a single generalized helper,
`applyPermanentCopy(state, sourceCardIid, targetCard, { typeSuffix, colorOverride, ownAbilities })`,
shared by Copy Artifact, Clone, Vesuvan Doppelganger and Dance of Many:

- It looks up the target's static record in `CARD_DB` by `id`, or a token's in `TOKEN_DB` by `tokenId`.
  `copied` is that whole record, so a copy has every ability that the card has. Live battlefield state
  (counters, auras/enchantments[], eotBuffs, damage, tapped, etc.) is never in `copied`, so
  it is never copied.
- `typeSuffix` appends a type to the copied type string if not already present (Copy
  Artifact: `'Enchantment'`). `colorOverride` forces a specific color instead of the copied
  source's own color (Vesuvan Doppelganger: always blue, its own printed color, never the
  copied creature's).
- `ownAbilities` are the triggered abilities that the copy has besides the copied ones: Vesuvan
  Doppelganger's upkeep ability. SIMPLIFICATION: a Doppelganger that copies a Doppelganger has it once.
- `copyValues` on a permanent holds the copiable values that differ from its record: the color, type and
  abilities that a copy effect gave it, the form that Primal Clay took, or the size of a Spawn of Azar.
  A copy of that permanent gets them too, so a Clone of a Doppelganger is blue and can change.
- Legality of the target (`isArt`/`isCre`/etc.) is the caller's job, not this helper's --
  it assumes an already-validated target.
- Two shapes, both handled by the same call:
  - **ETB copy** (source not yet on any battlefield -- Copy Artifact, Clone, Vesuvan's initial
    entry, Dance of Many's token): the helper returns `{ copied }` only. `enterAsCopy`, or Dance of Many's case, builds the fresh
    permanent with `enteringCopy`, which also gives it the counters it enters with, enters it tapped if
    the card says so, and makes its random choices (`randomTraits`), and pushes it to `bf` directly from `resolveEff`, skipping RESOLVE_STACK's normal
    ETB push via the `alreadyOnBf` guard (Sprint A1). If no legal target exists, the source
    enters as itself (Copy Artifact: a plain inert Enchantment; Vesuvan: a 0/0 Shapeshifter
    that dies to state-based actions).
  - **Re-copy** (source already on a battlefield -- Vesuvan's recurring upkeep ability,
    the only current user of this path): the helper finds the existing permanent by
    `sourceCardIid` and returns `{ copied, state }`, where `state` has `copied` merged onto
    that permanent in place, after `withoutPrinted` took away everything printed on its old form.
    None of these keys touch iid, controller, counters, tapped or damage, so that battlefield
    state survives the re-copy.
- `COPIERS` lists the cards that may enter as a copy, by `effect`: what each can copy and how its copy differs.
- **Entering:** what the copied creature does as it enters, the copy does too (CR 707.5). `enterEffect` runs the
  `effect` of Hazezon Tamar, Mold Demon, Primal Clay and Shapeshifter (`ENTER_EFFECTS`) for the copy. A new card
  with such an effect belongs in that set. A re-copy doesn't enter, so it does none of this.
- **Leaving:** the copy keeps its real card as `ownCard`, and `zMove` puts that card into the other zone. `lastForm`
  on it is what it was, for "when this dies" and "when this leaves" (`findLeftBattlefieldCard`). A copy that
  phases out stays a copy.
- **Entering without being cast** (Animate Dead, Tawnos's Coffin): `zMove` asks the controller what to copy
  (`askWhatToCopy`, `pendingChoice` kind `enterAsCopy`). The biggest comes first, and the AI takes it. State-based
  actions leave the 0/0 alone until the answer. For the creatures in `ENTER_EFFECTS`, `zMove` runs `enterEffect`.
  Phasing in (Oubliette) is not entering. SIMPLIFICATION: if another question is open already, neither
  the copy nor a Primal Clay or Shapeshifter gets to ask.
- Off the battlefield, Primal Clay and Shapeshifter are as printed. The form or number that they had is gone.

### Triggered-ability targeting (`ability.requiresTarget` / `pendingTriggerTarget`)

Vesuvan Doppelganger's upkeep ability ("At the beginning of your upkeep, you may have this
creature become a copy of target creature...") is the first triggered ability in this
codebase to need a *fresh battlefield target* at trigger-resolution time, rather than a
fixed option list. The existing `ability.requiresChoice` mechanism (Soul Net and others)
only supports presenting a small set of named options via `pendingChoice` -- it has no
concept of clicking a permanent. Rather than build a second, parallel targeting system,
this extends the two places targeting already exists:

- **Engine (`DuelCore.js`)**: `resolveTrigger()` gained a second suspend branch,
  `ability.requiresTarget`, parallel to `requiresChoice` -- it suspends `processTriggerQueue`
  by setting `state.pendingTriggerTarget = { sourceCardId, controller, triggerId,
  eventPayload }` and re-inserting the trigger at the front of `triggerQueue`, exactly like
  `requiresChoice` does for `pendingChoice`. A new action, `RESOLVE_TRIGGER_TARGET { iid }`,
  resumes it: `iid: null` means the (always-optional) ability was declined; otherwise the
  targeted permanent is attached to the resolving effect's payload as `tgtC` and
  `resolveTriggeredEffect` runs normally.
- **UI (`useDuelController.ts`)**: the existing cast/activate targeting flow (`castFlow`,
  `selectCastTarget`, `handleCardClick`'s `castFlow?.mode === 'targeting'` battlefield-click
  routing, the cast-prompt confirm/skip buttons) gained a third `castFlow.kind`, `'trigger'`,
  alongside the pre-existing `'spell'`/`'ability'`. A `useEffect` watches
  `s.pendingTriggerTarget` and auto-opens `castFlow` with `mode: 'targeting'`,
  `requiresTarget: false` (the ability is always "you may") when it belongs to the human
  player; `advanceCastFlow`'s `'trigger'` branch dispatches `RESOLVE_TRIGGER_TARGET` directly
  (no mana step -- the ability has no cost) instead of `CAST_SPELL`/`ACTIVATE_ABILITY`.
  Neither `DuelScreen.tsx` nor `DuelScreenMobile.tsx` needed any changes: both already derive
  the cast-prompt's source card and cost generically (`kind === 'spell' ? hand : bf` lookup,
  cost falls back to `undefined` when no ability/cost is found), so the existing rendering
  covers the new kind automatically. The AI loop (still in `useDuelController.ts`, per this
  file's ownership rule) resolves its own `pendingTriggerTarget` directly: it picks the best
  creature on either battlefield by power+toughness (excluding the copying permanent itself)
  and declines if none exists.

### Primal Clay's ETB modal choice (not a copy effect)

Primal Clay ("As this creature enters, it becomes your choice of a 3/3 artifact creature, a
2/2 artifact creature with flying, or a 1/6 Wall artifact creature with defender...") looks
similar to a copy effect but is not one -- its oracle text (re-verified against Scryfall) is
a fixed three-mode choice with no target creature involved, so it does not use
`applyPermanentCopy`. It resolves through the same direct-from-`resolveEff`
`createPendingChoice` convention as Alchor's Tomb's `colorChoiceTarget` (kind:
`'primalClayChoice'`, handled in `RESOLVE_CHOICE`): the chosen mode's power/toughness/
keywords are set directly on the entering permanent, and the Wall mode appends `Wall` to its
subtype ("in addition to its other types") rather than replacing it.

## 18.7 Layer 2 — Conditional Control Change (Aladdin, Old Man of the Sea, Guardian Beast)

Layer 2 (control-changing effects) uses a `controlGrant` field stored directly on the
stolen permanent (not in `eotBuffs`, which expire at cleanup).

### controlGrant shape

```js
controlGrant: {
  grantorIid:        string,   // iid of the granting permanent (Aladdin or Old Man)
  grantorController: string,   // 'p' | 'o' -- who had control before, target of revert
  condition:         string,   // a key of CONTROL_CONDITIONS
  under:             object,   // the grant that this one covers, if any. It counts again after a revert
}
```

### changeControl(state, iid, to, grant)

The only way control of a permanent changes. It keeps damage, counters, Auras and whether it is tapped, leaves combat, and has summoning
sickness (CR 302.6). `owner` ('p' | 'o') is on the card only while somebody else controls it. When it leaves the battlefield, `zMove` sends it to
its owner's graveyard, hand, exile or library. A creature returned from the other player's graveyard has an `owner` too.

`revertControlGrant` uses it to give a permanent back to `grantorController`.

### Control Magic, Steal Artifact and Animate Dead

They are records in their host's `enchantments[]` like other Auras (`attachAura`), so they go when the host goes. Control Magic and Steal
Artifact give control with a `whileGrantorControlled` grant. When Animate Dead leaves, the creature is sacrificed (`mod.raisedHost`), and
the creature gets -1/-0. An Aura spell whose target is gone goes to its owner's graveyard (`auraWithoutHost`).

### checkControlGrants(state)

Called at the end of every `checkDeath` pass and of `RESOLVE_STACK`. Evaluates each bf permanent with a
`controlGrant`:
- `whileGrantorControlled`: if the grantor is no longer on the bf of whoever controls the permanent, revert.
- `whileTappedAndPowerLte`: if the grantor is not tapped, or if the stolen creature's
  computed power exceeds the grantor's current power, revert.

### Old Man of the Sea: staying tapped

While he holds a creature, Old Man stays tapped through the untap step and his controller is
asked with the `optionalUntap` upkeep choice. Untapping him reverts the creature at once.
Without a creature he untaps like any other (`holdsNobody`).

### Guardian Beast (static prevention)

`effect:"guardianBeast"` on the card causes `collectEffects` in `layers.js` to grant
`INDESTRUCTIBLE` (Layer 6) to all same-controller noncreature artifacts while it is untapped.

In `DuelCore.js`:
- `aladdinsSteal` case: fizzles if the target is a noncreature artifact protected by an
  untapped Guardian Beast controlled by the same player.
- `enchantCreature` case: returns early if the target is a noncreature artifact protected
  by an untapped Guardian Beast. The pre-existing-aura exception is handled by this being an
  "at-enchant-time" check only; auras already attached before Guardian Beast entered are
  unaffected.

## 18.8 Layer 3 — Persistent Text Substitution (Sleight of Mind, Magical Hack)

Layer 3 effects use **baked-in field mutation** at resolve time so that direct `.color` and
`.keywords` reads in DuelCore.js and AI.js see the substituted value without going through
`computeCharacteristics`.

### Sleight of Mind (color substitution)

At resolution: `swapColorWord` replaces the color word in `protection`, `damageShieldColors`,
a lord's `targets`, a counter ability's color, and `text`. The card's own color stays. The old
values are kept in `printedWords`, and `zMove` puts them back when the card leaves the
battlefield. A permanent without such a word is not a target (`colorWordsOf`).

### Magical Hack (land-type substitution)

At resolution: replaces `fromKw` with `toKw` in `card.keywords[]`. Stores
`textSwap: { type:'landtype', from, to, enterTs }` on the card.

### Layer 3 in computeCharacteristics

`collectEffects` reads `card.textSwap` and pushes a `{ layer:3, ... }` entry.
`computeCharacteristics` re-applies the substitution from `textSwap` (idempotent on an
already-mutated field; ensures correct computed output for all callers using the layer
pipeline). `from/to landtype`
keyword swaps are processed in Layer 3 before Layer 6.

### Passing from/to values through the stack

`CAST_SPELL` stores `fromColor`, `toColor`, `fromKw`, `toKw` from the dispatch action onto
the stack item so `resolveEff` can read them. The UI is responsible for populating these
fields when the player selects the substitution targets.

## 18.9 Layer 4 -- Baked Type-Effect Fields (Living Lands, Kormus Bell, Blood Moon, Evil Presence)

Deferral Sweep 2. Closes the gap where `computeCharacteristics` could compute a Layer-4
type change for display, but `isCre`/`isLand` and every hot-loop combat/death/AI predicate
read `card.type` directly and never saw it.

### Design: baked recompute, not per-call layers evaluation

`isCre`/`isLand` do **not** call `computeCharacteristics()`. That would walk every
battlefield effect on every invocation, and both predicates run in combat resolution,
`checkDeath`'s SBE loop, and AI/MCTS search -- multiplying cost and risking re-entrancy
(reading state that is mid-mutation). Instead, `DuelCore.js` bakes the computed result onto
each battlefield permanent as four optional fields, written by `recomputeTypeEffects(state)`
(exported from `DuelCore.js`):

| Field | Meaning when present |
|---|---|
| `typeEff` | Space-joined computed type string (e.g. `"Land Creature"`). Absent = use `card.type`. |
| `subtypeEff` | Space-joined computed subtype string (e.g. `"Swamp"`). Absent = use `card.subtype`. |
| `colorEff` | Computed color, only baked when a type-changing effect also sets it (Kormus Bell). Absent = use `card.color`. UI-only consumer (Card.jsx); state-aware callers should prefer `computeCharacteristics(card, state).color` directly (see `canBlockDuel` below). |
| `landTypeOverride` | Set to a basic land type name (`"Mountain"`, `"Swamp"`, etc.) when a Layer-4 effect **fully replaced** (not merely added to) a land's subtype down to exactly one recognized basic land type it didn't print. Drives the "lost its printed abilities, taps for only that color" simplification for Blood Moon and Evil Presence. |

```js
export const isLand = c => { const t = c?.typeEff ?? c?.type; return t === "Land" || !!t?.includes("Land"); };
export const isCre  = c => !!(c?.typeEff ?? c?.type)?.includes("Creature");
```

`isLand` keeps both the strict-equality and substring branches: Living Lands/Kormus Bell
produce a `typeEff` of `"Land Creature"`, which must still satisfy `isLand`.

**Audit result: no existing isLand call site's true/false answer changes.** `card.type` (the
raw printed field) is never mutated by this feature -- only the new `typeEff` field is added
-- so before this sweep every permanent's `isLand()` result was already computed from the
same raw field this sweep still falls back to when no type-changing effect is baked. The
only permanents that ever get a non-empty `typeEff` are Forests/Swamps animated by Living
Lands/Kormus Bell, and for those `isLand` still returns `true` (via the substring branch)
exactly as it did before (via the strict-equality branch on the still-unchanged
`card.type`). Blood Moon and Evil Presence only ever touch `subtypeEff`/`landTypeOverride`,
never `typeEff`, so they don't affect `isLand` at all. The substring branch is added for
forward compatibility (a future effect that changes a land's base *type*, not just
subtype) and is exercised by `tests/scenarios/type-eff-baking.test.js`.

### `globalTypeEffect` (Living Lands, Kormus Bell, Blood Moon)

A new `collectEffects` section in `layers.js`, structurally parallel to the existing
`lordEffect`/`globalPump` section but for LANDS matched by a fixed filter instead of
creatures matched by subtype/color, and modifying Layer 4 (type)/Layer 5 (color)/Layer 7b
(set P/T) instead of Layer 6/7c:

```js
{ effect: 'globalTypeEffect', globalTypeEffect: { filter: 'Forest'|'Swamp'|'nonBasicLand',
  addTypes?, setSubtypes?, setPower?, setToughness?, setColor? } }
```

`matchesGlobalTypeFilter(card, filter)` matches against the affected card's **base printed**
type/subtype, not any already-baked `typeEff`/`subtypeEff` -- `collectEffects` snapshots all
effects before applying them in timestamp order, so this intentionally does not chase
dependencies between two type-changing effects stacked on the same land (e.g. Evil Presence
+ Living Lands on one Forest). This is a documented SIMPLIFICATION consistent with this
codebase's existing precedent for layer edge cases.

`resolveEff`'s `case "globalTypeEffect"` is log-only (mirrors `lordEffect`/`globalPump`) --
the effect is entirely read-time, applied via `collectEffects` and baked by
`recomputeTypeEffects`.

### Evil Presence: existing `enchantLand` + `layerDef` machinery

Evil Presence needed no new mechanism -- it fits the existing per-permanent aura path:
`effect: 'enchantLand', mod: { layerDef: { layer: 4, setSubtypes: ['Swamp'] } }`.
`collectEffects` already reads `aura.mod.layerDef` for attached auras (see S18.4).

### `recomputeTypeEffects(state)` -- where it's called from and why

One choke point does not exist (permanents enter/leave the battlefield via several
different code paths), so it's called from three well-defined points, chosen because they
are the only places new type-changing effect *sources* can appear/disappear or a land can
enter under an existing one:

1. **`zMove`** (end of function, when `tz === 'bf' || fromZone === 'bf'`): the documented
   single choke point for every bf <-> gy/exile/hand/lib move. Covers `checkDeath` (a land
   dying while animated), destroy/bounce effects, and tutor-to-bf effects.
2. **`PLAY_LAND`** (end of case): a land entering while Living Lands/Kormus Bell/Blood Moon
   is already out must be baked immediately.
3. **`RESOLVE_STACK`** (end of case, after the ETB push and `onResolve`): covers Living
   Lands/Kormus Bell/Blood Moon themselves entering (animating every matching land already
   on the battlefield) and Evil Presence attaching (via `enchantLand`, invoked earlier in
   the same case through `resolveEff`).

`zMove`'s non-`bf` zone-reset branch (`tz === "gy"|"hand"|"exile"|"lib"`, broadened from the
previous `"gy"|"hand"`-only check to also cover `exile`/`lib`) now also resets
`typeEff`/`subtypeEff`/`colorEff`/`landTypeOverride` to `undefined` -- a land that dies while
animated by Living Lands must arrive in the graveyard as a plain land card, not a creature.

### Summoning sickness

`PLAY_LAND` previously hardcoded `summoningSick: false` (lands had no `{T}`-ability
sickness restriction). Now that a land can become a creature, it sets
`summoningSick: !hasKw(c, HASTE)` like every other zone-entering permanent. This is safe for
existing (non-animated) lands: nothing reads `summoningSick` on a land unless `isCre()` is
also true. The UNTAP-step pass already clears `summoningSick` for every permanent
(including lands) at the start of its controller's turn regardless of type, so "was this
land already under my control when the turn began" is tracked correctly for free.

### Mid-combat revert (CR 506.4-adjacent)

`recomputeTypeEffects` detects, per permanent, `isCre(before) && !isCre(after)`. If the
permanent was `attacking`/`blocking` when it lost creature-ness, it's cleared
(`attacking: false, blocking: null`) and spliced out of `state.attackers` -- the same
pattern the pre-existing `ebonyHorse` case uses for a creature that leaves combat alive
(untap-and-remove-from-combat), minus the untap (losing creature-ness doesn't untap it).
This deliberately does **not** also clean `state.blockers` map entries or other creatures'
`.blocking` pointers referencing the departed attacker -- `ebonyHorse` doesn't either, and a
blocker whose attack target is no longer iterated in `resolveCombat`'s `for (const attId of
state.attackers)` loop simply deals/receives no damage from that pairing, which is the
existing tolerated-dangling-reference behavior for a creature that dies mid-combat (see
`if (!att) continue` in the same loops, now broadened to `if (!att || !isCre(att)) continue`
as defense-in-depth).

### Blood Moon / Evil Presence: mana and ability loss (`landTypeOverride`)

Real Blood Moon does not remove a nonbasic land's non-type-derived printed abilities (per
Gatherer rulings) -- this project's Forge-derived design directive for both Blood Moon and
Evil Presence deliberately simplifies this: a land whose subtype is fully replaced down to
one basic type is treated as having lost its other printed abilities and having only that
basic type's mana ability. `landTypeOverride` (see table above) drives two targeted
overrides, not a new subsystem:

- `applyOvergrowthTap` (the actual land-tap-for-mana resolver, despite its name): if
  `c.landTypeOverride` is set, the tapped-for color is forced to that type's mana
  (`{Plains:W, Island:U, Swamp:B, Mountain:R, Forest:G}`), overriding both the caller's
  requested color and `c.produces`.
- `ACTIVATE_ABILITY`: a single guard at the top of the case (`if (card.landTypeOverride)
  return ...`) blocks every other printed ability. Safe as a single choke point because a
  land's basic-type mana ability is never itself routed through `ACTIVATE_ABILITY` (only
  `TAP_LAND`/`applyOvergrowthTap` is) -- so this guard can't accidentally block the one
  ability the land is supposed to keep.

### Color-aware combat legality

`canBlockDuel`'s protection and Fear checks previously compared against raw `at.color`/
`bl.color`. Fixed to read `computeCharacteristics(at/bl, state).color` (already computed
there for protection) so a Kormus-Bell-blackened Swamp is correctly recognized as black for
protection-from-black and Fear, matching the "still lands, still creatures" oracle intent
for the color Layer 5 sets. `layers.js`'s CDA evaluators (`swampCount`, `forestCount`,
`forestBonus`, etc.) similarly now read a peer permanent's `subtypeEff ?? subtype` so Evil
Presence turning a Forest into a Swamp is correctly reflected in Forest/Swamp-counting CDAs
(Nightmare, Kird Ape, etc.) -- these read another permanent's already-baked field from
state, which is safe (no self-reference), unlike `matchesGlobalTypeFilter`'s intentional
base-subtype snapshot above.

### UI consumption

`isCre`/`isLand` are the only sanctioned way for UI code to check creature/land-ness.
`useDuelController.ts`'s `pCreatures`/`pLands`/`pPerms` (and `o*` counterparts) and
`handleBfClick`'s combat-phase routing now use `isCre`/`isLand` instead of a raw
`card.type?.includes('Creature')` check, so an animated land is clickable to declare as an
attacker/blocker. `pLands`/`oLands` additionally exclude currently-creature lands
(`isLand(c) && !isCre(c)`) so an animated land renders once, in the creatures row, not
twice. `src/ui/Battlefield/Half.tsx` (desktop) had its own duplicate local
`isLandCard`/`isCreatureCard` helpers (previously keyed off `card.isAnimatedLand`, the
Mishra's Factory-only flag) reworked to delegate to the shared `isLand`/`isCre`. Mishra's
Factory and Jade Statue use `typeEff` too: `becomeCreature` gives them a Layer 4 and a Layer 7b
`eotBuffs` entry, and nothing sets `isAnimatedLand` any more. `FieldCard.tsx`'s local `isCre` check was fixed the same way.

**Known display gap (pre-existing, not introduced here):** `getDisplayPT` (used by
`FieldCard` to show P/T with no `state` available) only sums `eotBuffs`/counters -- it does
not reflect Layer 7a/7b baked P/T. Plague Rats, Keldon Warlord, and Sorceress Queen-style
cards already have this same gap; animated lands under Living Lands/Kormus Bell inherit it
(they display as 0/0 instead of 1/1 in the card frame, though `getPow`/`getTou` with state
are correct). Not fixed here -- would require passing computed P/T down from a
state-aware ancestor, out of scope for this sweep.

---

## 19. Card Tools MCP Server (`tools/card-mcp-server/`)

Local stdio MCP server for card database work. Five tools: card lookup, audit cross-reference,
stub validation, rules conflict check, missing card generation. Uses
`scryfall/shandalar-card-pool.json` as primary data source with Scryfall API fallback.
Not part of the game build.

---

---

## 20. Group P Card Handlers (2026-06-04)

~60 Group P cards wired. Effect strings in cards.js map to resolveEff cases in DuelCore.js.

### New resolveEff cases
- `pumpAttackersEOT` — Morale: attacking creatures +1/+1 until EOT
- `debuffNonwhiteEOT` — Holy Light: nonwhite creatures -1/-1 until EOT
- `destroyAllArtifacts` — Shatterstorm: all artifacts to graveyard
- `inferno6` — Inferno: 6 damage to all creatures and players
- `damageAttackers1` — Sandstorm: 1 damage to each attacker
- `jovialEvil` — deals 2*opponent_white_creatures to target opponent
- `destroyAllBlack` — Cleanse: all black creatures to graveyard
- `ashesToAshes` — exile 2 nonartifact creatures; caster loses 5 life
- `stormSeeker` — deals damage equal to target's hand size
- `destroyForests` — Acid Rain: all Forests to graveyard
- `typhoon` — deals opponent's island count as damage
- `bloodLust` — +4/-X where toughness floors at 1
- `detonate` — destroy artifact with mv=X; deal X to its controller
- `pumpWallsEOT` — Shield Wall: caster's Walls +0/+3 until EOT
- `mightstoneAttackPump` — log-only; Mightstone is a continuous static effect
- `energyTap` — tap creature, add colorless equal to its mv
- `gainFirstStrikeEOT` — Emerald Dragonfly: gain first strike until EOT
- `removeFlying` — Radjan Spirit: target loses flying until EOT (via layerDef eotBuff)
- `destroyBlueCreature` — Spinal Villain: destroy target blue creature
- `damage4Any` — Aladdin's Ring: 4 damage to any target
- `untapTarget` — Jandor's Saddlebags: untap target creature
- `psionicEntity` — 2 to any target; 3 to itself
- `globalDebuffPower1EOT` — Bone Flute: all creatures -1/-0 until EOT
- `debuffTargetPower2EOT` — Staff of Zegon: target creature -2/-0 until EOT
- `preventDamage1Any` / `preventDamage1Creature` — Amulet/Oasis: prevention shield
- `ebonyHorse` — untap attacker, remove from combat, set ebonyHorsed flag
- `fightTargets` — Arena: two creatures deal power damage to each other
- `warBarge` — target gains islandwalk EOT; the buff carries `warBargeIid`
- `jadeStatue` — artifact becomes 3/6 Golem until EOC
- `grantBandingEOT` — Helm of Chatzuk: target gains banding until EOT
- `addManaWithSelfDamage` — Elves of Deep Shadow: add {B}, take 1 damage

### New creature fields
- `cantAttackTurn` — turn number through which the creature cannot attack (Wall of Dust)
- `ebonyHorsed` — flag set when a creature is removed from combat by Ebony Horse
- `eotBuffs[].warBargeIid`, `eotBuffs[].sandalsIid` — the artifact that granted islandwalk. `zMove` reads them when the
  War Barge leaves or the creature with the Sandals dies

### Deferred (higher complexity)
- `jandors_ring` — requires tracking the last-drawn card identity
- `leviathan` — enters-tapped + no-untap + upkeep sacrifice + attack sacrifice cost
- `jade_monolith` — damage redirect from creature to player

---

## 21. Tutor Modal System + Transmute Artifact (2026-06-05)

### Tutor Effects

`resolveEff case "tutor":` immediately shuffles the library and sets `pendingTutor` (never picks randomly).

Player resolution: `TutorModal` (DeckManager visual language). Valid choices selectable; invalid grayed below divider.
- Search input, color filter buttons (hidden when filter is not 'any'), sort by CMC/Name/Type.
- "Decline to Find" always present in footer.
- Valid cards above divider (selectable, onClick dispatches CHOOSE_TUTOR or CHOOSE_TUTOR_TRANSMUTE).
- Invalid cards below divider (grayed, not clickable).

AI resolution: `scoreLibCard()` picker in `useDuelController.ts`. Declines if no valid choices exist.

`destination='top'`: remaining library reshuffled after choice; chosen card placed at `lib[0]`.
`reveal=true`: card name appears in log (opponent-visible). Use for type/color/CMC-restricted tutors only.

### Transmute Artifact

Three-step interactive flow:
1. **pendingTransmuteSacrifice**: Player chooses which artifact to sacrifice (`TransmuteSacrificeModal`). Decline fizzles spell.
2. **pendingTutor** (_transmuteMode=true): Player searches library for any artifact (`TutorModal` with filter='artifact'). Decline puts spell to graveyard.
3. **pendingTransmutePay** (if chosen artifact CMC > sacrificed CMC): Player taps mana for difference (`TransmutePayModal`). Confirm ETBs artifact; Decline puts chosen card to graveyard. Mana snapshot restored on decline.

If chosen artifact CMC <= sacrificed CMC: ETBs for free (no pay step).

### New UI Components
- `src/ui/duel/TutorModal.tsx` -- library search modal
- `src/ui/duel/TransmuteSacrificeModal.tsx` -- artifact sacrifice selection
- `src/ui/duel/TransmutePayModal.tsx` -- mana payment tracking

### New State Fields
- `pendingTutor: null | { caster, filter, destination, reveal, shuffledLib, _transmuteMode, _sacrificedCmc }`
- `pendingTransmuteSacrifice: null | { caster }`
- `pendingTransmutePay: null | { caster, tutored, required }`

### New Action Types
`CHOOSE_TUTOR`, `DECLINE_TUTOR`, `CHOOSE_TUTOR_TRANSMUTE`, `CONFIRM_TRANSMUTE_SACRIFICE`, `DECLINE_TRANSMUTE_SACRIFICE`, `CONFIRM_TRANSMUTE_PAY`, `DECLINE_TRANSMUTE_PAY`

---

## Continuous Effects and Aura Mechanics (Migrated from CLAUDE.md)

> **Skip log:** `Layer System` skipped -- `# 18. Layer System` already exists in SYSTEMS.md.
> **Skip log:** `Protection Enforcement` skipped -- `## 17.6 Protection Enforcement (Combat Integration)` already exists in SYSTEMS.md.

### Lord Effect Pattern

Cards with `effect:"lordEffect"` or `effect:"globalPump"` are NOT resolved via `resolveEff`.
They are continuous static abilities read by `getPow`, `getTou`, and `hasKw` at compute time.
Do not add mutations for these effects in `resolveEff`. The lord layer in these three
functions scans the full battlefield each call -- keep this read-only.

Color targets (`"white"`, `"black"`, etc.) match against `card.color` (single-letter uppercase).
Subtype targets (`"goblin"`, etc.) match via word-split of `card.subtype.toLowerCase()`.

---

### Pump / Flying Keyword -- Activated Ability Routing

All activated-ability pump and flying effects must route through eotBuffs via the
effectOverride map in DuelCore.js. Direct mutation of card.power, card.toughness,
or card.keywords is prohibited for activated effects.

effectOverride map covers: pumpPower->pumpPowerEOT, pumpToughness->pumpToughnessEOT,
pumpSelf->pumpSelfEOT, pumpX->pumpXEOT, gainFlying->gainFlyingEOT, grantFlying->grantFlyingEOT

---

### Spirit Link

Implemented as mod:{spiritLink:true} on the aura. The aura's controller gains the life, whoever controls the
creature, for all damage the creature deals. `spiritLinkGain` in DuelCore.js is called from `hurt`, `hurtCreature` and
the creature damage in `resolveCombat` (not via triggeredAbilities pipeline -- auras are not standalone
battlefield permanents and are not iterated by emitEvent). A player who drops to 0 life loses before gaining any.

---

### Aura ETB Side-Effects (enchantCreature handler)

ETB side-effects on enchantCreature mods are handled inline in the enchantCreature
case in DuelCore.js, after the aura is attached. Current mod flags with ETB logic:
  paralyzed       -- taps the host on entry
  regenerationAura -- grants {G}:regenerate activated ability to host
  earthbind       -- if host has flying: deal 2 damage, mutate aura mod to add
                    removeKeywords:[FLYING]

---

### Aura Death Triggers (checkDeath)

Aura mods that trigger on host death are scanned inline in checkDeath BEFORE zMove
fires, while dyingCard.enchantments is still intact.
  creatureBond    -- deal damage equal to host's toughness to its controller

---

### Venom (end-of-combat destruction)

Tracked via turnState.venomTargets[]. Populated in DECLARE_BLOCKER when either
attacker or blocker has a venom aura mod. Destroyed in advPhase at COMBAT_END.
Regeneration suppresses venom destruction (vic.regenerating check). Cleared each
COMBAT_END regardless of whether destruction succeeded.

---

### Invisibility (blocking restriction)

Checked inline in canBlockDuel via enchantments[].mod.invisibility. Only Walls
(subtype includes 'Wall') may block invisible creatures.

---

### Animate Wall (Wall-only target restriction)

Enforced in enchantCreature handler via mod.enchantWallOnly guard before attachment.
Uses mod:{removeKeywords:[DEFENDER_ID], enchantWallOnly:true}. Layer 6 removeKeywords
from aura mods is now supported by collectEffects in layers.js.

---

### Keldon Warlord

CDA counts non-Wall creatures you control (including itself). Wall check uses
x.subtype?.includes('Wall') in the keldonWarlord CDA_EVALUATORS entry in layers.js.

---

### Gaea's Liege

CDA uses forestCountLiege evaluator in layers.js. When card.attacking is true, counts
defending player's Forests; otherwise counts controller's Forests.

---

## Tutor Framework (Migrated from CLAUDE.md)

Cards with `effect:"tutor"` trigger `pendingTutor` on resolution.
Optional card data fields (default if absent):
- `tutorFilter`: `'any'|'artifact'|'creature'|'instant'|'sorcery'|'enchantment'|'land'`
- `tutorDestination`: `'hand'|'top'`  (`'top'`: reshuffle remaining, chosen goes to `lib[0]`)
- `tutorReveal`: `boolean`  (`true` = opponent sees card name in log; use for type-restricted tutors)

Player resolves via `TutorModal` (search+filter+sort UI matching DeckManager visual language).
AI auto-resolves via `scoreLibCard()` in `useDuelController.ts`.
Transmute Artifact: three-step flow -- `pendingTransmuteSacrifice` -> `pendingTutor(_transmuteMode)` -> `pendingTransmutePay`.
"Decline to Find" is always available; logs `"caster declines to find a card."`.

### State fields (tutor/transmute)

```
pendingTutor: null | {
  caster: 'p'|'o', filter: TutorFilter, destination: 'hand'|'top',
  reveal: boolean, shuffledLib: Card[],
  _transmuteMode: boolean, _sacrificedCmc: number
}
pendingTransmuteSacrifice: null | { caster: 'p'|'o' }
pendingTransmutePay: null | { caster: 'p'|'o', tutored: Card, required: number }
```

### Action types (tutor/transmute)

| Action | Payload | Description |
|--------|---------|-------------|
| `CHOOSE_TUTOR` | `{ iid }` | Player picks card from library |
| `DECLINE_TUTOR` | `{}` | Player declines to find; library stays shuffled; logged |
| `CHOOSE_TUTOR_TRANSMUTE` | `{ iid }` | Player picks artifact during Transmute search |
| `CONFIRM_TRANSMUTE_SACRIFICE` | `{ iid }` | Player selects artifact to sacrifice |
| `DECLINE_TRANSMUTE_SACRIFICE` | `{}` | Player declines; spell fizzles; logged |
| `CONFIRM_TRANSMUTE_PAY` | `{}` | Player pays mana difference; drains pool; artifact ETBs |
| `DECLINE_TRANSMUTE_PAY` | `{}` | Player declines payment; mana restored; tutored card -> GY |

### TransmutePayModal display

- Layout: compact `position: fixed; top: 0; left: 0; right: 0` banner. No full-screen overlay -- battlefield remains tappable behind it.
- Paid counter: shows `totalNow` (sum of all mana currently in pool). Pre-existing pool mana counts toward payment, matching the engine's `CONFIRM_TRANSMUTE_PAY` validation (`totalMana >= required`).
- `canConfirm = paid >= required`. Aligns with engine check -- no divergence possible.
- `snapshotMana` is still passed and used to gate the Undo Tap button (non-null means taps exist to undo). It is no longer used for the paid/available calculation.

Permanents entering via CHOOSE_TUTOR_TRANSMUTE or CONFIRM_TRANSMUTE_PAY use
`summoningSick: !hasKw(card, 'HASTE')` -- do NOT hardcode false.

## 22. Overworld Structure Types

Map size: `MAP_W = 64`, `MAP_H = 40`.

Structure counts per run: towns 18-22, dungeons 14-16, castles 5, ruins 10-14.

### RUIN

- Tile shape: `tile.ruinData = { name, looted, hasGuardian }`
- Always visible (no `clued` gate)
- Guardian fight uses context `'ruin_guardian'`
- `handleDuelEnd` re-opens the ruin modal on win via `setActiveTile` + `setModal('ruin')`
- Loot draw uses weighted pool: common x3, uncommon x2, rare x1
- No dungeon screen -- single modal interaction only

# 24. Cast/Activate Flow Redesign (2026-06-19)

## 24.1 Overview

The player cast/activate flow is a five-step sequential process. All prompts
are rendered inline inside the player's own Banner strip. No modal or overlay
is used.

### Steps

1. Player selects a card in hand (or a permanent with an activated ability).
2. Player clicks **Cast** or **Activate**.
3. **[Target step]** If the spell/ability requires or offers targets, targeting
   mode opens inside the Banner. The player clicks a valid target (creature,
   player, or stack item) to select it.
4. **[Mana step]** If the player's mana pool does not already satisfy the cost,
   mana mode opens in the Banner showing the outstanding cost. The player taps
   lands/artifacts to fund it.
5. When the cost is fully satisfied the spell/ability is dispatched to the
   stack automatically.

## 24.2 Optional Targets

Cards with `optionalTarget: true` in their card-data entry open the targeting
step but include a **Skip** button. Skipping advances with `selectedTargets = []`
and `castSpell(..., null)`. Currently only Twiddle carries this flag.

`optionalTarget` is a card-data field consumed exclusively by the UI/hook layer
(`isOptionalTarget` helper in `useDuelController.ts`). DuelCore has no awareness
of it.

## 24.3 Required Targets

Cards whose `effect` is in `EXPLICIT_TARGET_EFFECTS` (or which trigger
`isCounterEffect`/`isBebRebEffect`) require at least one target before the flow
can advance. The **Confirm** button inside the Banner is hidden at 0 targets.

## 24.4 Shared State: `CastFlowState`

`castFlow: CastFlowState | null` in `useDuelController.ts` replaces the previous
`pendingCast` state. Fields:

| Field | Type | Description |
|---|---|---|
| `kind` | `'spell' \| 'ability'` | Cast or activate |
| `sourceIid` | `string` | IID of the card/permanent |
| `abilityId` | `string \| null` | Activated ability ID (null for spells) |
| `mode` | `'targeting' \| 'mana' \| null` | Current flow step |
| `selectedTargets` | `string[]` | Accumulated target IIDs |
| `requiresTarget` | `boolean` | `needsAnyTarget && !isOptionalTarget` |
| `maxTargets` | `number` | Max targets (always 1 in current impl) |
| `canTargetPlayers` | `boolean` | Whether player/opp life totals are valid targets |

## 24.5 Key Helpers (`useDuelController.ts`)

| Export | Purpose |
|---|---|
| `needsAnyTarget(card)` | `needsExplicitTarget || isCounterEffect || isBebRebEffect` |
| `isOptionalTarget(card)` | `Boolean(card?.optionalTarget)` |
| `getManaShortfall(pool, cost, xVal)` | Returns `{needed, have}` or null |
| `EXPLICIT_TARGET_EFFECTS` | Set of effect strings that require a target at cast time |
| `beginCastFlow(card)` | Opens the flow for a spell |
| `beginActivateFlow(card, abilityId)` | Opens the flow for an activated ability |
| `selectCastTarget(iid)` | Adds a target (creature IID, 'p', 'o', or stack item IID) |
| `confirmCastTargets()` | Advances from targeting to mana step (or casts if mana ready) |
| `cancelCastFlow()` | Cancels flow; dispatches `UNDO_MANA_TAPS` if mana was tapped |

## 24.6 Auto-fire

A `useEffect` watching `[s.p.mana, castFlow]` fires `castSpell`/`activateAbility`
automatically when mana becomes sufficient. This lets the player tap a single land
and have the spell cast without any extra click when that tap satisfies the cost.

## 24.7 Bug Fixes (delivered with this feature)

| Bug | Fix |
|---|---|
| Icy Manipulator activated ability opened no target prompt | Added `tapTarget` to `ACTIVATE_TARGET_EFFECTS` in `useDuelController.ts` |
| Counterspell/Force Spike on mobile lacked explicit stack-item selection UI | `castFlow.selectedTargets[0]` is used instead of a top-of-stack fallback; StackDisplay receives `selectedItemId` and `onItemClick` from the flow |

## 24.8 Banner Cast Prompt UI

Both `src/ui/Battlefield/Banner.tsx` (desktop) and `src/ui/Mobile/Banner.tsx`
(mobile) accept a `castPrompt?: CastPromptProps` prop. The castPrompt is rendered
as an inline flex container inside the Banner, right-aligned after the mana pool.

Targeting mode shows: label ("Select target" / "Select target (optional)") +
optional Confirm button (visible only when `targetsSelected >= 1`) + optional
Skip button (visible only when `canSkip`) + Cancel button.

Mana mode shows: "NEED" label + `<Cost>` chip for the outstanding cost + Cancel
button.

`data-testid` anchors: `cast-prompt`, `cast-prompt-label`, `cast-prompt-confirm`,
`cast-prompt-skip`, `cast-prompt-need`, `cast-prompt-cancel`.

## 24.9 System File Map

| File | Change |
|---|---|
| `src/hooks/useDuelController.ts` | `CastFlowState`, flow handlers, `ACTIVATE_TARGET_EFFECTS`, exported helpers |
| `src/ui/Battlefield/Banner.tsx` | `CastPromptProps`, `castPrompt` prop, inline UI |
| `src/ui/Mobile/Banner.tsx` | Same as desktop Banner |
| `src/DuelScreen.tsx` | Wires castFlow to Banner, ActionBar, StackDisplay |
| `src/ui/Mobile/DuelScreenMobile.tsx` | Same wiring; removed local `targetingFor`/`pendingTarget` state |
| `src/data/cards.js` | Added `optionalTarget: true` to Twiddle |
| `src/hooks/__tests__/useDuelController.castFlow.test.ts` | Vitest unit tests CAST-FLOW-01 through CAST-FLOW-08 |

---

# Section 25 -- Color Spheres: a payment when a spell is cast

Crystal Rod (blue), Iron Star (red), Ivory Cup (white), Throne of Bone (black) and Wooden Sphere (green): "Whenever a player
casts a [color] spell, you may pay {1}. If you do, you gain 1 life."

- They are normal triggered abilities (Section 17.4): the ability goes on the stack above the spell, and there is a round of
  priority. As it resolves, its controller is asked whether to pay.
- The AI pays when it can spare the mana (`canSpare` in `aiCards.js`).
- The former state `pendingSphereTrigger` and the action `SPHERE_TRIGGER_RESOLVE` are gone from the engine.

# Section 26 — Ante System (Complete)

## Overview

Ante is an opt-in, per-new-game toggle (title screen, default off) that stakes a
random card from each player's deck on every duel for the rest of that campaign
run. Threaded: `TitleScreen` toggle -> `onStart({ ..., anteEnabled })` ->
`startConfig.anteEnabled` -> `useOverworldController`'s `anteEnabled` state
(seeded once at mount, not re-toggleable mid-run) -> `duelCfg.anteEnabled` ->
`buildDuelState(..., anteEnabled, ...)`.

## Duel-State Shape

```
anteP:       Card | null   // player's forced pre-game ante (set once, in buildDuelState)
anteO:       Card | null   // opponent's forced pre-game ante
anteExtraP:  Card[]        // additional ante-zone cards the player contributes mid-game
anteExtraO:  Card[]        // additional ante-zone cards the opponent contributes mid-game
anteEnabled: boolean
ownershipChanges: { cardId, card, newOwner: 'p'|'o' }[]  // Section below
```

`buildDuelState` sets `anteP = pd[0]` / `anteO = od[0]` (when `anteEnabled` and a
library exists) immediately after hand-draw splicing, then **removes** that card
from `pd`/`od` before they become `p.lib`/`o.lib` -- the anted card is set aside
for the whole duel; it is never drawable or playable.

`anteP`/`anteO` remain single-card scalars (existing tests assert this shape).
`anteExtraP`/`anteExtraO` generalize the model to mid-game ante additions
(Contract from Below, Demonic Attorney, Rebirth, Jeweled Bird) without touching
the scalars.

## Reconciliation (`handleDuelEnd`, `useOverworldController.js`)

Real ante rules resolve as winner-takes-the-whole-ante-zone. The player's stake
is `anteP` + `anteExtraP`; the opponent's stake is `anteO` + `anteExtraO`.

- **Win**: the opponent's whole stake is added to `binder`. The player's own
  stake is untouched (nothing removes it from `deck`).
- **Loss**: each card in the player's own stake is removed from `deck` (matched
  by `id`). Nothing happens to the opponent's stake (opponents don't persist
  between duels).

This sweep runs inside the `if (won) {...} else {...}` branch, unlike
`ownershipChanges` below.

## Ownership Exchanges (Bronze Tablet, Tempest Efreet)

Bronze Tablet and Tempest Efreet exchange ownership of an arbitrary card
**unconditionally** -- not contingent on who wins the duel, and permanent per
their oracle text. `owner` on a card (Section 18.7) lasts only for the duel, so both
cards push entries onto `ownershipChanges: { cardId, card, newOwner }[]` when
their exchange effect resolves.

`handleDuelEnd` sweeps `ownershipChanges` **unconditionally**, outside the
win/loss branch:
- `newOwner === 'p'`: the card is added to `binder`.
- `newOwner === 'o'`: the matching card (by id) is removed from `deck`.

Since AI opponents don't persist a collection between duels, an exchange in the
opponent's favor only has an observable lasting effect on the player's side
(the `deck` removal) -- there is no opponent-side collection to add to.

## New Ante Cards (Part 7 batch)

| Card | Effect key | Notes |
|---|---|---|
| Contract from Below | `contractFromBelow` | Discard hand, ante top of library to `anteExtraP`, draw 7. |
| Demonic Attorney | `demonicAttorney` | Each player antes their own top-of-library card to their own `anteExtra*`. |
| Jeweled Bird | `jeweledBirdAnte` (activated, `{T}`) | Antes itself (into `anteExtra*`, replacing the rest of that player's stake); all prior cards in that stake go to the controller's graveyard; draws 1. |
| Rebirth | `rebirthAnte` | SIMPLIFICATION: real card lets each player individually choose to ante for a life-reset to 20. No per-player yes/no UI exists for this niche decision; each player auto-antes only when `life < 20` (matches the "no UI to decline" convention already used for Brainwash/Hasran Ogress). |
| Bronze Tablet | `bronzeTabletExchange` (activated, `{4},{T}`, targets a nontoken permanent an opponent owns) | Enters tapped (`entersTapped: true` card flag, generalized alongside the existing Kismet enter-tapped hook in `RESOLVE_STACK`). Exiles both permanents. SIMPLIFICATION: the targeted player's "may pay 10 life" decision auto-resolves (pay if `life > 10`, same convention as Rebirth). Declining pushes both `ownershipChanges` entries; paying puts Bronze Tablet in its owner's graveyard and leaves the target exiled with no ownership change. |
| Tempest Efreet | `tempestEfreetExchange` (activated, `{T}, Sacrifice`) | Implicit single-opponent target (no target UI needed in a 2-player duel). SIMPLIFICATION: same auto-pay-if-`life > 10` convention. Declining reveals a random card from the opponent's hand (reusing the existing `Math.floor(Math.random() * hand.length)` idiom from `discardX`/`discardOne`), swaps it into the caster's hand, and pushes both `ownershipChanges` entries. |
| Darkpact | `darkpactExchange` | See Section 27.2 (`pendingAnteExchange`) -- "target card in the ante" no longer needs a `castFlow` targeting domain; it's picked via a reused `TutorModal` at resolution time, same as Demonic Tutor's search. |

All seven cards carry `anteOnly: true` in `cards.js` (not string-matched against
`text`). `generateStartingDeck` (`src/data/difficulties.js`) takes an
`anteEnabled` parameter and filters `c.anteOnly` out of both `CARD_DB.filter(...)`
pool-construction sites whenever ante is off (default). Opponent archetype decks
(`ARCHETYPES` in `cards.js`) are fixed lists that were verified to contain none
of the seven ante-only ids, so no separate filter was needed there.

## UI

Both `DuelScreen.tsx` (`data-testid="ante-banner"`) and
`DuelScreenMobile.tsx` (`data-testid="ante-banner-mobile"`) display the combined
stake (`anteP`/`anteO` plus `anteExtraP`/`anteExtraO`) whenever `anteEnabled` and
the combined stake is non-empty.

# Section 27 — Generalized Choice Mechanisms (2026-07-05)

Three narrow, single-use-case choice mechanisms were each generalized minimally
to unblock four deferred cards (Alchor's Tomb, Darkpact, Ashnod's Battle Gear,
Tawnos's Weaponry). No fourth mechanism was introduced.

## 27.1 `pendingChoice` — generic creation path + `kind` dispatch

Previously `pendingChoice` was only ever created by `resolveTrigger()` for
triggered abilities with `requiresChoice`. `createPendingChoice(state, {
sourceCardId, controller, options, kind, ...extra })` (`DuelCore.js`) is now
the single place that sets `state.pendingChoice`; `resolveTrigger()` is just
one caller (`kind: 'triggered_ability_choice'`).

`RESOLVE_CHOICE` dispatches on `choice.kind`:
- `'triggered_ability_choice'` (default): unchanged -- resolves back through
  the triggered ability's `effect.options` (Soul Net and any future
  `requiresChoice` card).
- `'colorChoice'` (Alchor's Tomb): resolves directly, setting
  `choice.targetIid`'s permanent `.color` to the chosen option id. Same field
  the `colorLace` effect (Chaoslace/Deathlace/etc.) mutates -- no new
  color-override mechanism was introduced.

`ChoiceModal` (`src/ui/duel/ChoiceModal.tsx`) was extracted out of
`DuelScreen.tsx` into its own file (matching where `TutorModal` /
`ForceOfNatureUpkeepModal` already live) so it could be imported and rendered
by `DuelScreenMobile.tsx` too -- it was previously desktop-only, a real parity
bug independent of this batch. Both screens render it under the same
`s.pendingChoice && s.pendingChoice.controller === 'p'` gate.

### Alchor's Tomb

`{2}, {T}: Target permanent you control becomes the color of your choice.`
Modeled as `activated: { cost: "2,T", effect: "colorChoiceTarget" }`. The
`colorChoiceTarget` resolveEff case (fires from `RESOLVE_STACK`, same as any
other activated ability) validates `tgtC.controller === caster`, then calls
`createPendingChoice` with a 5-option W/U/B/R/G list and `kind: 'colorChoice'`.
The color change is permanent (no `eotBuffs`, no expiry) -- matches the oracle
text "(This effect lasts indefinitely.)"

## 27.2 `pendingAnteExchange` — Darkpact

Darkpact's `darkpactExchange` resolveEff case (fires on `RESOLVE_STACK`, same
as any sorcery) reads "You own target card in the ante" as a **targeting
restriction** (only cards the caster already owns in the ante zone are legal
targets), not as a separate ownership-changing effect -- see the completion
summary for the Forge (`GainOwnership`) vs. Oracle-text naming discrepancy this
resolves, and why network access to verify against live Scryfall rulings was
unavailable. It sets:

```
pendingAnteExchange: { caster: 'p'|'o', cards: Card[] }  // caster's own anteP/anteExtraP or anteO/anteExtraO
```

The picker reuses `TutorModal` directly (`library={pendingAnteExchange.cards}`,
`filter="any"`, `titleOverride="Darkpact — Choose a Card in the Ante"`) --
no new picker component. Resolution is a new action, `RESOLVE_ANTE_EXCHANGE
{ iid }` / `DECLINE_ANTE_EXCHANGE`, not `CHOOSE_TUTOR` -- that action's
resolution (move to hand, remove from library) doesn't match Darkpact's
exchange semantics. The chosen ante card is appended to the caster's library
(not shuffled in -- position isn't meaningfully random since only the top
card of a library is ever an exchange target by any existing effect) and the
former top card of the library takes its place in whichever ante slot (scalar
`anteP`/`anteO` or the matching `anteExtraP`/`anteExtraO` array entry) the
chosen card occupied.

## 27.3 Upkeep-choice registry — Ashnod's Battle Gear / Tawnos's Weaponry

`pendingUpkeepChoice` (previously a single hardcoded Force of Nature slot) is
now backed by `UPKEEP_CHOICE_HANDLERS` (`DuelCore.js`), a `handlerKey`-keyed
registry mirroring the `CARD_HANDLERS` pattern in `cardHandlers.js`:

```
UPKEEP_CHOICE_HANDLERS = {
  forceOfNatureUpkeep: { resolve(s, choice, action) { ... } },  // unchanged behavior
  optionalUntap:       { resolve(s, choice, action) { ... } },  // new
}
```

`pendingUpkeepChoiceQueue: []` holds any additional choices queued in the same
untap step; `pendingUpkeepChoice` always holds the front slot.
`queueUpkeepChoice(state, choice)` appends to the queue if the front slot is
occupied, else fills it directly. **The gate did not need to change from a
null check to a queue-emptiness check** -- every existing
`if (s.pendingUpkeepChoice) ...` site (the `ADVANCE_PHASE` gate, both screens'
render gates, `useDuelController.ts`'s `endTurn` effect) stays a plain null
check, because `pendingUpkeepChoice` is non-null exactly when the queue is
non-empty (`UPKEEP_CHOICE_RESOLVE` shifts the next queued item into the front
slot on every resolve).

The UI mirrors this with `UPKEEP_CHOICE_MODALS` (`src/ui/duel/
upkeepChoiceRegistry.tsx`), keyed by `handlerKey`, replacing the hardcoded
`ForceOfNatureUpkeepModal` render in both `DuelScreen.tsx` and
`DuelScreenMobile.tsx` with a lookup.

### Ashnod's Battle Gear / Tawnos's Weaponry

Both are `optionalUntap: true` artifacts with a `{2},{T}` pump ability
(`pumpWhileTapped` resolveEff case) that sets `+X/+Y` on a target creature "for
as long as this artifact remains tapped." The pump is stored directly on the
source artifact (`whileTappedPump: { targetIid, power, toughness }`) and read
by `layers.js`'s `collectEffects` as a Layer 7c continuous effect gated on
`src.tapped` -- the bonus ends automatically the instant the artifact untaps;
no separate duration/expiry tracking exists or is needed (mirrors how Old Man
of the Sea's `whileTappedAndPowerLte` control grant is already tapped-gated
rather than duration-tracked).

The untap-step loop in `DuelCore.js` (the generic non-land/non-creature
fallthrough) computes `optionalUntapTargets` from permanents with
`c.optionalUntap && c.tapped && c.whileTappedPump` *before* the untap `.map()`
runs (keeping the map a pure per-card transform), leaves them tapped in the
map, then queues an `optionalUntap` upkeep choice per target -- but only when
`ns.active === 'p'`. For the opponent (`'o'`), the artifact is simply left
tapped with no queued choice (auto-decide: keep the bonus, since it was
activated in the first place because it's worth having -- same "no UI to
decline" convention as Brainwash/Hasran Ogress/Rebirth elsewhere in this
file). This is why no opponent-side AI wiring was added to
`useDuelController.ts` for this mechanism.

`pumpRequiresControl: true` (Ashnod's Battle Gear only) restricts the pump
target to a creature the caster controls; Tawnos's Weaponry omits it (targets
"target creature," either side).

# Section 28 — Token Creation and Poison Counters (2026-07-06)

## 28.1 Token Registry (`src/data/tokens.js`)

Tokens are defined in `TOKEN_DB`, a separate array from `CARD_DB` (per the
World Map / Duel Engine / Card Database separation rule) so token definitions
never leak into deckbuilding, binder, or card-search UIs that enumerate
`CARD_DB`. A token entry mirrors a card definition minus deckbuilding-only
fields (no `cost`/`cmc`/`rarity`): `{ tokenId, name, type, subtype, power,
toughness, color, keywords, triggeredAbilities }`.

`makeTokenInstance(tokenId, controller)` (`DuelCore.js`, alongside
`makeCardInstance`) produces the same instance shape as
`makeCardInstance` (`iid, controller, tapped, summoningSick, attacking,
blocking, damage, counters, enchantments, tokens, exerted`), sourced from
`TOKEN_DB` instead of `CARD_DB`, plus `isToken: true`.

`createToken(state, tokenId, count, controller, sourceIid = null)` places
`count` copies onto `controller`'s battlefield (assigning `enterTs` the same
way `zMove` does for layer ordering). `sourceIid`, when given, tags each
token so later effects can distinguish tokens made by one specific permanent
from any other source of the same token type (Tetravus's remembered-token
tracking, S28.3).

## 28.2 Token Lifecycle — CR 111.7 "Ceases to Exist"

A token that leaves the battlefield ceases to exist rather than moving into
its destination zone. Enforced at a single choke point: `zMove` (`DuelCore.js`)
is already the sole path every bf -> gy/exile/hand/lib move takes (death via
`checkDeath`, bounce, exile, sacrifice, activated-ability sac costs all call
it) -- `zMove` checks `card.isToken && fromZone === 'bf' && tz !== 'bf'` and,
if true, skips appending the card into the destination zone entirely. The
`ON_PERMANENT_LEAVES_BF` emission (and `ON_CREATURE_DIES` for a dying token,
emitted by `checkDeath` independently of `zMove`) still fires normally, so
"when a permanent/creature leaves/dies" triggers still see a vanishing token
correctly as having died -- only the zone-placement is skipped.

One call site bypassed `zMove` (`ashesToAshes`'s manual `bf`/`exile` splice)
and was converted to call `zMove(ns, tid, w, w, "exile")` instead, both for
token correctness and to remove a duplicate zone-move implementation.

## 28.3 Cards Implemented

### The Hive, Serpent Generator — plain token creation

`{5},{T}` / `{4},{T}` activated abilities (`activated: { cost, effect }`,
resolved via the same `ACTIVATE_ABILITY` -> stack -> `RESOLVE_STACK` path
every other activated ability uses). `createWaspToken` / `createSerpentToken`
are `resolveEff` switch cases that call `createToken(ns, tokenId, 1, caster)`.
Adapted from Card-Forge/forge (`t/the_hive.txt`, `s/serpent_generator.txt`),
GPL-3.0. See `THIRD_PARTY_NOTICES.md`.

### Rukh Egg — delayed token creation at the next end step

"When this creature dies, create a token at the beginning of the next end
step" needs a delayed trigger, but Rukh Egg itself is off the battlefield by
the time the end step arrives, so the pending creation can't live on the
card. `triggeredAbilities: [{ trigger: { event: "ON_CREATURE_DIES", scope:
"self" }, effect: { type: "queueEndStepToken", tokenId, count } }]` appends
`{ tokenId, count, controller }` to a new state-level array,
`state.pendingEndStepTokens: []`. The `PHASE.END` block (already draining
the `returnToHandNextEnd` one-offs) drains this array too --
calling `createToken` per entry and clearing the array. Adapted from
Card-Forge/forge (`r/rukh_egg.txt`), GPL-3.0.

### Tetravus — remembered-token tracking + variable-count choice

Enters with three +1/+1 counters via the existing `etbCounters: { P1P1: 3 }`
mechanism (no new infrastructure -- same field Transmute Artifact and normal
`RESOLVE_STACK` ETB already read).

Both upkeep abilities are optional and variable-count ("remove **any
number**"/"exile **any number**"), so neither is expressed as a declarative
`triggeredAbilities` entry -- like Magnetic Mountain and Shapeshifter before
it, Tetravus is checked directly in the `PHASE.UPKEEP` block
(`c.id === "tetravus"`), gated `w === ns.active && w === 'p'`
(**SIMPLIFICATION**: same "AI never opts in" convention as Magnetic
Mountain/Shapeshifter -- an opponent-controlled Tetravus never activates
either ability). Each ability queues an upkeep choice
(`tetravusRemoveCountersPrompt` / `tetravusExileTokensPrompt` in
`UPKEEP_CHOICE_HANDLERS`) that, on resolve, computes the *actual* eligible
range (current `counters.P1P1`, or the count of this Tetravus's own Tetravite
tokens still on the battlefield) and opens a `kind: 'numberChoice'`
`pendingChoice` with one discrete option per count from 0 to max -- the same
"numeric-input variant of the pending-choice shape" Magnetic Mountain/Power
Leak/Shapeshifter already use (discrete 0..N options), not a new modal type.

Remembered-token tracking: `createToken`'s `sourceIid` parameter tags every
Tetravite token created with this Tetravus's `iid`
(`NUMBER_CHOICE_HANDLERS.tetravusCreateTokens`). The exile ability
(`tetravusExileTokens`) filters eligible tokens by
`x.isToken && x.tokenId === "tetravite" && x.sourceIid === choice.sourceCardId`,
so a Tetravite token from a hypothetical different source (or a different
Tetravus) is never eligible. Exiling calls `zMove(..., "exile")` -- which,
per S28.2, makes the token cease to exist -- and adds one +1/+1 counter to
Tetravus per token exiled.

`cantBeEnchanted: true` on the Tetravite token definition is data-only and
unenforced, matching the existing unenforced `noOtherAuras` flag on
Consecrate Land -- no aura-targeting restriction is checked anywhere in this
engine for either flag. This is a known simplification, not a bug.

Adapted from Card-Forge/forge (`t/tetravus.txt`), GPL-3.0.

### Marsh Viper, Pit Scorpion, Serpent Generator's Snake token — poison-granting

A new condition type, `selfIsDamageSourceToPlayer`
(`payload.sourceId === card.iid && (payload.targetId === 'p' ||
payload.targetId === 'o')`), mirrors the existing `selfIsDamageSource`
(El-Hajjâj) but additionally restricts to player-targeted damage -- a
creature-targeted hit (blocked/blocking) does not grant poison. A new effect
type, `grantPoisonCounters` (`{ type: "grantPoisonCounters", amount }`),
adds `amount` to `state[payload.targetId].poisonCounters`. Both follow the
exact `triggeredAbilities: [{ trigger: { event: "ON_DAMAGE_DEALT" },
condition, effect }]` declarative shape El-Hajjâj already established --
no bespoke per-card dispatch. Marsh Viper grants 2, Pit Scorpion grants 1,
Serpent Generator's Snake token grants 1 (defined directly on the
`snake_poison` `TOKEN_DB` entry, so every Snake the artifact creates carries
the trigger automatically). Adapted from Card-Forge/forge
(`m/marsh_viper.txt`, `p/pit_scorpion.txt`, `s/serpent_generator.txt`),
GPL-3.0.

## 28.4 Poison Counters — Win Condition and Display

`checkWinConditions()`'s `poisonLimit` default was `?? 5`; the real MTG rule
(and both Marsh Viper's and Pit Scorpion's own oracle text) is ten. Fixed to
`?? 10`. `state.p.poisonCounters` / `state.o.poisonCounters` (already present
on `PlayerState`, previously always 0) are now actually written to by
`grantPoisonCounters`, and the existing `checkWinConditions()` alt-loss check
(`poisonCounters >= poisonLimit`) is exercised for the first time.

Display: `Banner.tsx` (desktop, `src/ui/Battlefield/`) and `Banner.tsx`
(mobile, `src/ui/Mobile/`) are two independent components (not shared) --
both were given a `poisonCounters?: number` field on their `BannerPlayer`
prop and a conditionally-rendered indicator (`!!player.poisonCounters`),
reusing each file's own existing zone-stat idiom: `ZoneCount` (desktop,
alongside Library/Graveyard) and `ZoneChip` (mobile, alongside LIB/GY/HAND).
`DuelScreen.tsx` and `DuelScreenMobile.tsx`'s `pData`/`oData` were updated to
pass `poisonCounters: s.p.poisonCounters` / `s.o.poisonCounters` through.

## 28.5 What Poison Support Covers vs. Does Not

Section 6.10 previously stated poison/infect was "deliberately not ported" /
"not live in this engine" (and individual card stub comments repeated this).
That is now only partially true:

- **Poison-granting is live.** `grantPoisonCounters` +
  `selfIsDamageSourceToPlayer` are real, tested mechanisms; Marsh Viper, Pit
  Scorpion, and Serpent Generator's Snake token all grant poison counters on
  unblocked combat damage to a player, and a player reaching the (now
  correct) ten-counter threshold loses the game.
- **The `Infect` keyword itself is still not implemented.** `KEYWORDS.INFECT`
  still has no combat-damage implementation in `DuelCore.js` -- a creature
  with infect still deals ordinary damage (reducing life, not toughness via
  -1/-1 counters) and does not convert its combat damage to players into
  poison counters automatically. Only cards with an explicit
  `grantPoisonCounters` triggered ability grant poison; no general
  infect/toxic/wither mechanic exists.

## 29. Damage Shields — `hurt()` Source Metadata + Exact-Identity Prevention/Redirect

### 29.1 `hurt()` source metadata coverage

`hurt(s, who, amt, src, meta)`'s `meta` param carries `{ sourceIid, sourceType,
combat, unblocked, isLifeLoss }`. `sourceType` is one of `'creature' |
'artifact' | 'enchantment' | 'land' | 'planeswalker' | 'spell'`, computed by
`inferSourceType(card)` (`DuelCore.js`, next to `isCre`/`isArt`/etc.). As of
this section, essentially every `hurt()` call site in `DuelCore.js` populates
`meta` wherever a source card object is actually in scope at the call site.
The handful of call sites where no real source card is in scope (mana burn;
Nafs Asp's delayed draw-step drain, which only persists a counter, not an
iid, past the triggering combat damage; Castle Inferno, a game modifier with
no card identity; Channel, whose life payment leaves no battlefield trace)
correctly pass `meta: null` -- CoP-style effects legitimately cannot target an
untraceable source, this is not a gap to close.

### 29.2 `turnState.damageShields`

`turnState.damageShields: { p: [], o: [] }`, reset at CLEANUP alongside
`damageBySourceType`. Each entry: `{ chosenSourceIid, chosenSourceController,
mode: 'prevent' | 'redirect', shieldSourceIid, shieldSourceName }`.
`chosenSourceController` and `shieldSourceName` are captured at pick time
(not re-derived later) specifically so Eye for an Eye's redirect still works
correctly after both the chosen threat and Eye for an Eye itself may have left
the battlefield/stack.

This models a *specific, already-chosen* source (Forge's `ChosenCardStrict` /
"target card in the ante" precedent) -- not a standing color-based ward
re-checked generically. Choosing Sengir Vampire as your "black source of your
choice" does not shield you from a different black creature dealing damage
later; only that exact permanent or spell (by `iid`) is shielded, once.

`hurt()` checks `meta?.sourceIid` against the target player's
`damageShields` list at the top of its `amt > 0` branch, before the existing
`combatDamageShield`/flat `damageShield` checks (unrelated mechanisms). On an
exact match, the shield entry is removed (one-time consumption) and:

- `mode: 'prevent'` -- returns state unmodified by this damage instance (no
  life change, no `damageBySourceType` bump), matching how other prevention
  effects in the engine already short-circuit.
- `mode: 'redirect'` (Eye for an Eye) -- re-enters `hurt()` with the shield
  already consumed so the primary damage applies completely normally (with
  its original, unmodified `meta` -- all other meta-driven bookkeeping for
  that source, e.g. `damageBySourceType`, still fires), then issues a second,
  independent `hurt()` call dealing the same amount to
  `chosenSourceController`, sourced from the shield card itself with
  `meta: null`. `meta: null` is a hard recursion guard, not just a
  convention -- since the shield check requires `meta?.sourceIid`, a null
  meta can never match any shield entry, so this second instance can never
  itself be prevented or redirected, however many shields either player has
  armed.

### 29.3 Choosing a source (`chooseDamageShieldSource`)

All eight cards share one resolveEff effect key. `card.damageShieldColors`
(e.g. `['B']`, or `['B','R']` for Greater Realm of Preservation) and/or
`card.damageShieldTypes` (e.g. `['artifact']` for Circle of Protection:
Artifacts) gate the legal pool via `damageShieldMatches(card, candidate)`;
neither set (Eye for an Eye) matches any source. `card.damageShieldMode` is
`'prevent'` for all six Circles of Protection and Greater Realm of
Preservation, `'redirect'` for Eye for an Eye.

`buildDamageShieldPool(state, card)` returns every matching permanent on
either battlefield plus every matching spell currently on the stack (spell
entries carry `controller: item.caster` so a chosen spell can still be
attributed correctly). If the pool is empty the ability/spell fizzles (no
`pendingDamageShieldChoice` opens, matching this codebase's existing
"no legal target" fizzle convention).

For the human player, this pool is handed to `pendingDamageShieldChoice: {
caster, mode, shieldSourceIid, shieldSourceName, pool }` and rendered via the
existing generalized `TutorModal` (`library={pool} filter="any"`) -- the same
precedent as Darkpact's `pendingAnteExchange` picker (`docs/SYSTEMS.md`
S27.2), not a fourth bespoke picker. `RESOLVE_DAMAGE_SHIELD_CHOICE` /
`DECLINE_DAMAGE_SHIELD_CHOICE` resolve it. `DuelScreen.tsx` /
`DuelScreenMobile.tsx` dispatch these two actions directly (raw `dispatch`,
already used elsewhere in both screens for one-off actions like
`CITY_OF_BRASS_DAMAGE`) rather than adding wrapper functions to
`useDuel.js`/`useDuelController.ts`.

For the opponent (`caster === 'o'`), there is no picker UI to drive, so
`chooseDamageShieldSource` auto-chooses the first legal pool entry
synchronously within the same resolveEff case -- same "no UI to choose which
X" auto-decide convention used elsewhere in this file (e.g. `sacArt`/`sacCre`
costs above) -- rather than ever leaving a `pendingDamageShieldChoice` with
`caster: 'o'` outstanding, which nothing would resolve. Because of this,
`useDuelController.ts`'s auto-pass-priority/phase-advance gate only needed
`s.pendingDamageShieldChoice` added to its "any player-required choice pauses
the loop" list (mirroring `pendingAnteExchange` etc.) -- no opponent-side
auto-decide effect was needed there, unlike Darkpact's ante-exchange picker.

### 29.4 Cards

| Card | Cast cost | Activation cost | Filter | Mode |
|---|---|---|---|---|
| Circle of Protection: Black/Blue/Green/Red/White | `{1}{W}` | `{1}` | matching color | prevent |
| Circle of Protection: Artifacts | `{1}{W}` | `{2}` | artifact type | prevent |
| Greater Realm of Preservation | `{1}{W}` | `{1}{W}` | black or red | prevent |
| Eye for an Eye | `{W}{W}` (Instant, no activation) | -- | any source | redirect |

# Section 29 — Cleanup-Step Hand-Limit Discard (pendingCleanupDiscard)

## Overview

CR 514.1: at cleanup, a player over their maximum hand size chooses and discards
down to it. Previously this engine auto-discarded from the end of the hand array
with no player choice. The human player (`'p'`) now gets an interactive picker;
the AI opponent (`'o'`) keeps the pre-existing auto-discard (`AI.js`'s `planEnd`
already documents this as fully delegated to `DuelCore.js`).

## State Shape

```
pendingCleanupDiscard: { controller: 'p', count: number } | null
```

Set in `advPhase`'s `PHASE.CLEANUP` handler in `DuelCore.js` when the active
player is `'p'` and `hand.length > effectiveMax` (`effectiveMax` accounts for
Library of Leng's "no maximum hand size"). Never set for `'o'` -- the AI branch
still uses the original `while` loop discarding the last N cards.

## Phase-Advance Gate

`ADVANCE_PHASE` is blocked while `pendingCleanupDiscard` is set, parallel to the
`pendingUpkeepChoice`/`pendingConditionalCounter` guards.
The rest of the CLEANUP block (EOT buff expiry, emblem expiry, Pestilence-style
sacrifice checks) still runs unconditionally in the same `advPhase` call --
only the transition out of CLEANUP into the next turn's UNTAP waits.

## Resolution Action

`RESOLVE_CLEANUP_DISCARD { iids: string[] }` -- handled in `DuelCore.js`,
adjacent to `ADVANCE_PHASE`. Rejects (no-ops) unless `iids.length` exactly
matches `pendingCleanupDiscard.count`, all iids are unique, and all iids are
present in the controller's hand. On success, discards each card via the
existing `discardCard` choke point (`cause: 'gameRule'`, same as the AI path),
so `DISCARD_REPLACEMENTS` (Library of Leng), `ON_DISCARD`, and trigger-queue
draining all apply unchanged.

## Human Resolution

`CleanupDiscardModal.tsx` (shared, `src/ui/duel/CleanupDiscardModal.tsx`) renders
on both `DuelScreen.tsx` and `DuelScreenMobile.tsx` when
`s.pendingCleanupDiscard.controller === 'p'`. Multi-select: clicking a hand card
toggles it in/out of a local selection capped at `count`; the confirm button is
disabled until exactly `count` cards are selected (no decline -- CR 514.1
discard is mandatory). Dispatched via `useDuel.js`'s `resolveCleanupDiscard(iids)`.

# Section 30 — Legend Rule (CR 704.5j) Infrastructure

## Overview

Infrastructure-only: the state-based action that enforces "a player can't
control two or more legendary permanents with the same name." No card in
`cards.js` sets the `Legendary` supertype yet -- this unlocks 0 cards by
itself. The 61 Legends-set creatures that need this rule are a separate,
future batch (see `docs/ROADMAP.md`'s A9 audit), same shape as how the Layer
system (Section 18) shipped before the cards that needed it were batched in.

## `isLegendary(c)`

`DuelCore.js`, alongside `isCre`/`isLand`. Same `typeEff ?? type` fallback,
checks for the `"Legendary"` supertype prefix on the type line (CR 205.4a --
e.g. `"Legendary Creature"`, `"Legendary Land"`), matching how real Magic type
lines are printed.

## `checkLegendRule(state)` (exported)

Checked independently per player: groups that player's own `bf` by
`isLegendary(c)` permanents, keyed by exact `card.name`. A group of 2+ is a
violation for that player only -- two different players each controlling a
same-named legendary permanent is legal and never triggers anything. Unlike
`checkDeath`, the loser(s) aren't picked automatically -- CR 704.5j hands the
choice to the controller -- so a violation creates a `pendingChoice` via the
existing `createPendingChoice()` factory (Section 27) rather than moving
anything immediately:

```
pendingChoice: {
  kind: 'legendRuleChoice',
  controller: 'p' | 'o',
  legendName: string,               // the shared card.name
  options: [{ id: iid, label }, ...], // every same-named copy this controller has
  ...
}
```

`options[].label` disambiguates same-named copies via whatever instance state
actually differs -- `enterTs` (when populated; RESOLVE_STACK's default ETB
push does not set it), damage marked, non-zero counters, tapped status --
falling back to a plain `"Copy N"` ordinal when nothing distinguishes them.

**Collision convention (ASSUMPTION B, same as Library of Leng's
`discardToLibraryChoice`, Section 27.1):** `pendingChoice` is a single slot.
If already occupied, `checkLegendRule` is a no-op for now; the next
SBA-triggering event that calls it will re-detect the violation once the slot
frees. If both players have a violation simultaneously, only the first found
(`p`, then `o`) gets a `pendingChoice`; resolving it re-invokes
`checkLegendRule`, which then queues the second, matching `checkDeath`'s own
loop-until-clean shape without needing a separate queuing mechanism.

## Threading (manual, per-call-site -- matches `checkDeath`'s own convention)

`checkLegendRule` is NOT centralized into a single dispatch wrapper. It is
called manually everywhere battlefield composition or control could change,
piggybacking on existing centralization points rather than adding a fresh
call at every individual card effect:

| Insertion point | Covers |
|---|---|
| `RESOLVE_STACK` (after its existing `recomputeTypeEffects` call) | Every `resolveEff()` case that places or changes control of a permanent -- normal ETB, `stealCreature`, `copyPermanentCharacteristics`, `vesuvanEtbCopy`, `aladdinsSteal`, `oldManSteal`, `enchantLand`/`enchantArtifact`'s Kudzu-style branches, `oubliettePhaseOut`, `moldDemonETB`, `shapeshifterETB`, `jihadETB`, `lichETB`, `reanimate`, `reanimateOwn`, `controlCreature`, `fetchBasicToBf` -- all of these are only ever reached via this one case. |
| `PLAY_LAND` (after its own `recomputeTypeEffects` call) | Playing a land. |
| `createToken()` (after its own `recomputeTypeEffects` call) | Token creation, including the delayed Rukh Egg (`pendingEndStepTokens`) path. |
| `checkDeath`'s tail (right after `checkControlGrants`) | `revertControlGrant`'s control reversion, for every one of `checkDeath`'s ~15 call sites. |
| `tawnosCoffinReturn()` helper (its one shared return path) | All 3 call sites: UNTAP-phase untap detection, and the `tawnosCoffinReturn`/`oubliettePhaseIn` `resolveTriggeredEffect` cases. |
| Nether Shadow's graveyard-recursion return (upkeep block in `advPhase`) | Doesn't route through `zMove` or `RESOLVE_STACK`. |
| `controlToHighestLife` (Ghazbán Ogre, `resolveTriggeredEffect`) | Triggered-ability-driven control change; not covered by `RESOLVE_STACK`'s tail. |
| `modalChoice`'s `RESOLVE_CHOICE` branch | Re-enters `resolveEff()` directly, bypassing `RESOLVE_STACK`'s post-resolve check. |
| `CHOOSE_TUTOR_TRANSMUTE` / `CONFIRM_TRANSMUTE_PAY` (Transmute Artifact) | Direct tutor-to-battlefield placement, not routed through `zMove`. |

## World rule (CR 704.5k)

`checkWorldRule` runs in front of `checkLegendRule` in `RESOLVE_STACK` and `checkDeath`. With more than one "World" permanent on the
battlefield, all but the one with the newest `enterTs` go to their owners' graveyards, and all of them on a tie. Nobody chooses anything.

## `RESOLVE_CHOICE` — `'legendRuleChoice'` branch

Finds the chosen permanent by `action.optionId`; every *other* permanent the
same controller has sharing `choice.legendName` is moved to its owner's
graveyard via `zMove` directly (CR 704.5j: a legend-rule loss is a graveyard
move, not a destroy -- it does not route through `checkDeath`'s destroy path
or log as "destroyed"). Clears `pendingChoice`, then re-invokes
`checkLegendRule` to catch a simultaneous second violation (see collision
convention above).

## AI policy: `chooseLegendRuleKeep(choice, state)` (`AI.js`)

Same deterministic-policy-function convention as `chooseMarufFetch`/
`chooseDiscardToLibrary`. Keeps whichever same-named copy has more invested
value (counters, attached Auras, damage-adjusted toughness), falling back to
the first option when nothing distinguishes them. No `Math.random()`.
Dispatched from `useDuelController.ts`'s `pendingChoice` `useEffect`, same
branch shape as `bandAttackerDamageOrder`/`discardToLibraryChoice`.

## UI

No new component. `ChoiceModal.tsx` (Section 27.1) already renders any
`{id,label}[]` options array generically; `legendRuleChoice` needed zero UI
changes.

# Section 34 -- Real-Time Overworld (Godot)

Approved by the owner on 2026-12-23. Applies to the Godot version only. The web game keeps the
step rules in Sections 7, 23 and 27. Lives in `src/session/overworld.js`.

## 34.1 Time

- Time passes in fixed slices of 1/30 second. One of the web game's steps equals 0.5 seconds.
- The clock runs while the player stands still. It stops in towns, castles, ruins, dungeons, duels
  and every open window.
- All chance comes from one seeded stream. The same seed and input give the same journey.
- The numbers below are first values, to be tuned by playing.

## 34.2 Walking

- The player moves freely in any direction. Water blocks, and the player slides along it.
- A tile takes 0.25 seconds times its terrain cost (`moveC`): plains 1, forest, mountain and island
  2, swamp 3. The web game shows these costs but never charges them.
- Magical Boots lower the cost by 1, to no less than 1. Dwarven Pick makes mountains cost 1, and
  Amulet of Swampwalk makes swamps cost 1.
- Steering by key or stick, or walking to a chosen spot by the quickest known way. Unknown tiles
  count as land of cost 2, and the way is planned again whenever new tiles come into view.
- Fog clears in a 5x5 box around the player's tile, as on the web.

**Size of the land** (the owner, 2026-12-29):

- A new campaign's land is 96 by 60 tiles, with twice the towns, dungeons and ruins of the web game's 64 by 40, and still
  five castles. A campaign saved before keeps its small land and everything about it.
- Walks are one and a half times as long, so food lasts 11.25 seconds and a town under attack holds out for 23.
- How far out a place lies is the larger of its distance across and down, as a share of the way from the middle to the
  edge: near below 0.4, far below 0.65, remote beyond. Enemies grow stronger by the same share of the land as before.

| | Near | Far | Remote |
|---|---|---|---|
| Ruins: gold | 5 to 15 | twice that | four times that, and a gem |
| Ruins: card | common, uncommon or rare (3:2:1) | uncommon or rare (2:1) | rare |
| Dungeons: gold in chests and hoard | as before | twice | three times |
| Dungeons: hoard | 1 or 2 gems, 1 rare card | 1 gem and 1 rare card more | 2 gems and 2 rare cards more |

## 34.3 Enemies

- Placed as on the web, tier by distance from the middle of the map, but at most 18 at the start (27 on the larger
  land) instead of 40. With 40,
  a campaign took about 70 duels, half of them on the road.
- They move one tile per 0.6 seconds on any terrain, never onto water or a structure.
- Within two tiles, counted across and down, they walk straight at the player. Otherwise they
  wander tile by tile, with a 30% chance to wait 0.6 seconds instead.
- They stand still for 1.5 seconds when a journey starts, and after each meeting.
- An enemy meets the player at 0.6 tiles. It then leaves the map. A player on a structure can't be met.
- Levels (`roster.js`, the owner's decision, 2026-12-30). Who roams the land has one of the nine strengths of the 1997
  game: 44 enemies, each with their own deck from that game (`decksOriginal.js`). Level 1 to 9: Weak, Aggro, Typical,
  Lesser, Intermediate, Genies, Greater, Strong, Dragons. Their life is 10, 12, 14, 16, 18, 19, 20, 22 and 24, plus 2 for
  each difficulty above Apprentice, then eased like any enemy's (`ENEMY_LIFE`).
- The mix goes by the lairs entered (dungeons and castles, each counted once). The usual level is one more than the lairs,
  up to 9. Half of the enemies have it, 30% the level below and 20% the one above. At the two ends the missing side goes
  to the usual level. Duels won and towns don't count.
- An enemy's level is drawn when they appear and stays. When a lair is entered for the first time, those on the land who
  are now two or more levels below the usual one make way for others.
- Dungeon guards, ruin guardians, minions, inn guests and the thief are drawn from the same mix, in their color. A color
  without somebody at the level takes the nearest one.
- Henchmen and the machines of the dungeons have no level. Before 2 lairs they are no stronger than the first strength,
  before 5 the second (`RAMP`): a henchman then plays as somebody of the mix does. The mages in their castles and
  Arzakon are as they were.

## 34.4 Timed events

| Rule | Value |
|---|---|
| Food | 1 ration every 7.5 seconds of walking. Standing still is free. Without rations the player walks at half speed (Section 34.5). Can be switched off |
| A mage's attack on a town | Each living mage rolls every 90 seconds, 15 sooner for each town they hold, at least 45. 55% chance. 15 seconds to respond |
| Nomad's Map | Every 10 seconds |
| Finding a World Magic | Never by walking. Taking a dungeon's hoard gives one the player doesn't have, and sages sell them for 150 gold |
| Henchmen | After 40 seconds, 4% every 0.5 seconds, one at a time |

A straight conversion of the web game's attack rule (a roll every 3 to 6 seconds, 5 seconds to respond) lost
the campaign after 22 seconds of walking (median of 20 lands). With the numbers above it takes about 4.5
minutes if the player never defends a town. If they win every defense they can reach in time, most campaigns go
on past 20 minutes (12 lands).

## 34.5 The campaign around it

- Lives in `src/session/campaign.js`. Sections 9, 22 to 27 and 33 apply unless this section says otherwise.
- Enemies have 85% of the life in Sections 33.3 and 33.4, rounded (`ENEMY_LIFE`). On the web they have all of it.
- The world and the duel run apart. A duel starts from a setup the campaign writes, and only who won
  and the player's remaining life come back. A duel that breaks down counts for nothing.
- The hosted duel can't play every card yet (`src/session/cardSupport.js`). Those cards never appear in
  this campaign, and neither do ante cards unless it is played for ante (Section 34.9). In a starting deck, each is replaced by a random card of the same color, picked with
  the same rarity weights.
- A red amulet drops from an enemy playing a red deck, as on the web.
- Life above the maximum, gained in a duel, is kept. A lost duel leaves half the maximum life, rounded up.
  On the web it leaves 1.
- A duel can be given up at any time. It counts as lost, and a stake goes to the opponent.
- Relics outlive a campaign, as on the web: each one counts for later campaigns from the moment it is taken, also if that
  campaign is lost. A new campaign asks whether they come along. They then work in full from the start, and beating the
  mage who holds one gives no second. On the web they always come along, and a carried Amulet of Life gives no life.
- The end of a campaign, won or lost, shows a score with the web game's points: 1,000 for beating Arzakon, 50 for each
  mage, 10 for each dungeon cleared, 5 for each town saved, 2 for each card owned, 100 more for each of the Power Nine
  (`treasures` in `cardSets.js`), and 25 less for each time a mage took a town. It is never below 0. The best score is kept
  for each card set.
- The player gives a name when they set out. Without one they are the mage of their color, such as The Green Mage.
- Under Rules in the menu, the player can change two things at any time on the road: whether duels are for ante, and whether
  they eat. A new campaign starts with food. The page also names the card set (Section 8.4) and what its ruleset does, and
  describes only what `DuelCore.js` really does.
- The chronicle keeps the last 200 things the player was told, and each duel they went into, with the time on the road
  and in dungeons. It can be read anywhere, also in a dungeon.

**Draining the mages, and the player's mana links** (the owner, 2026-12-29, after the 1997 game):

- Each creature of a mage that the player beats costs that mage 2 life in their castle, down to half of what they had,
  rounded up. Those creatures are their henchmen, the attackers at a town and the garrison of a town they hold. Other
  enemies of the color don't count, and buying one off doesn't either. Arzakon is not drained. The castle tells what a
  mage has left.
- A town links its mana to the player when the player claims the reward of a quest its guild hall gave, or delivers
  what it sent. Each linked town is 1 more life and 1 more maximum life, once per town, on top of what the quest pays.
- While a mage holds a linked town, the link gives nothing. It works again once the town is free. This is kinder than
  the 1997 game, where the link was lost.

**Food, roads, amulets and decks** (the owner, 2026-12-29):

- Food. The player carries rations and starts with 10. Every town that isn't conquered sells 5 for 10 gold, up to 30
  carried. Without rations walking takes twice as long. Nothing else happens, and town attacks don't wait. A save from
  before gets 10. With food switched off nothing is eaten or sold, and nothing is slow.
- Roads. A new campaign's land has roads that join its towns, each time the next one nearest over land. Walking on a road
  is 1.3 times as fast as on the land under it. Enemies gain nothing from them. A land saved before has none.
- Amulets. A duel won on the land gives an amulet of the enemy's color, as only red ones did before. Each card shop
  offers one rare card of the color of its land for 3 amulets of that color, shown before paying. After the trade it
  offers another. The trades of 3 commons and 5 uncommons stay. The Staff of Thunder still takes red amulets.
- Decks. The player keeps 3 decks from one collection, and switches on the deck page. A card can be in more than one. A
  deck not used yet starts as a copy of the one in use. A card that was sold or lost is left out of a deck that has no
  copy of it, once that deck is taken out. There is no switching in a dungeon.

## 34.6 Towns, castles and other places

Lives in `src/session/campaignPlaces.js` and `campaignThreats.js`. Prices, rewards and enemies are the web game's.
These points differ or were open. The inn, specialties and town events exist only here:

- Inn. Resting works as before. After each night there, the innkeeper tells one thing: where a town, a ruin
  or a castle lies that the player doesn't know yet, which also puts it on the map, or which mage is likely to attack
  next. Dungeons stay with the sage.
- Guest. Each town has one guest who plays the player once, for a bet of 10, 20 or 30 gold. The winner gets the bet. The
  player starts with full life and afterwards has as much as before, so losing costs only the bet. It is never for ante.
  Who the guest is, is drawn once per town (`GUESTS` in `townFolk.js`, a color and a tier of 1 or 2 each). Older saves get
  theirs when they are opened. A duel that breaks down leaves bet and guest as they were.
- Specialty (`SPECIAL`). A shop sells cards of one color, that of its land, for 20% less, and pays 20% more for them. Cards
  of several colors, artifacts and lands have the usual price.
- Lands (`src/session/lands.js`, the owner's decision, 2026-12-28). Lands are cards to collect like any other.
  - Every card shop sells the basic land of the land it lies in, for 8 gold, any number of times. A shop held by the mage of
    that color doesn't.
  - When the player comes to a town, there is a 1 in 3 chance that its shop has a land for two colors as well, one of them
    the town's. It stays as long as a town event would, 120 seconds, and the town says so. A town under a mage has none.
  - One in ten rewards after a duel on the map is such a land, with the color of the enemy.
  - They are the lands of the card set that make exactly two colors, and City of Brass. Classic has 11, Spectral Chaos 5.
  - Trading commons or uncommons up never takes a land.
  - The deck page counts the cards and lands of each color.
- Stock (`RESTOCK`, the owner's decision, 2026-12-29). A town sells each card once. Sold cards are back 300 seconds on
  the road after the first of them was bought. Basic lands don't run out.
- Black market (`MARKET`, the owner's decision, 2026-12-29). It offers 20 rares that the town's card shop doesn't have, to
  pick from, at 3 times the price, and the Power Nine at 500. Another 20 after each restock.
- Towns lie at least 6 tiles apart, counted along the grid (`TOWNS_APART` in `MapGenerator.js`). Saved maps stay as
  they are.
- Town events (`EVENT`). On arrival there is a 20% chance for one, all equally likely. Then the town stays as it is for
  120 seconds, whether something happened or not. A town under a mage has none.
  - Market day: the card shop has two extra cards.
  - Feast: the night at the inn is free.
  - Thief: takes 15 gold. The player can let them go, or fight a tier 1 duel to get the gold back. That duel costs life
    like any other, but is never for ante. No thief comes to a player with less than 15 gold.

- A place opens when the player reaches its middle. Walking through to somewhere else does not open it.
- An attack shows its town on the map, even one nobody has seen.
- Delenia's castle shows the rule of Section 19, that the player's creatures lose landwalk. The web game's castle
  window still promises protection from non-white spells, which Section 19 rules out.
- Dominion (Arzakon) has no effect, so his window doesn't mention it.
- Mage's Focus deals the player one more card at the start of a duel, and after each mulligan. The web game
  shows the relic but doesn't use it yet.
- Each guild hall pays its quest once. After that it has no more quests. A quest that was given up is offered again.
- Chart the Wilds asks for 60 new tiles. The web game asks for 5, which is one step here.
- An older save follows the quest rules of the version that opens it. A quest that is already done stays done.
- The map shows the name of every place the player knows. A marker shows the way to where the player has promised to
  go, with the distance: the town of a delivery, else the nearest dungeon or castle they know if the quest needs one.
  If they know none, the task line says so. The guild hall says how far a delivery goes, and which way, beforehand.
- A delivery that pays a card pays the one the guild hall names before the player accepts. It is drawn when the land
  is made.
- A delivery that pays a mana link in the web game (Section 26.5) pays a favor here, because the link would only help a
  mage. Which of the three is drawn when the land is made, and the guild hall names it before the player accepts:
  - 1 permanent life.
  - The mage with the most towns loses one of them, living mages first. If no mage holds a town, it pays 1 permanent
    life instead.
  - No mage starts a new attack on a town for 120 seconds. Attacks under way go on, and a second truce adds its time.
- A deck may hold 4 copies of a card other than basic lands, any number with the Tome of Enlightenment.
- Dungeons are in Section 34.8.
- About one land in six comes from `MapGenerator.js` with only four castles, which can never be won. The missing
  one is put on the land farthest from the others. The web game still has this fault.

## 34.7 Saving

- Relics, the best score and the ascension levels (Section 35.5) are kept in a file of their own, `records.json`. Scores and
  levels are kept for each card set, and relics work in all of them. If the file is missing or damaged, they start over.
- There are 5 places for saved campaigns (the owner, 2026-12-29). A new campaign takes a free one. Once all are
  taken, the player chooses which it replaces. Winning or losing a campaign removes its save. An Ascent has one save.
- The game saves by itself: when a window opens or is answered, when a duel starts or ends, every 10 seconds of
  walking, and on leaving. Nobody can go back to an earlier save.
- Any moment can be saved, open windows included. A campaign goes on exactly as it would have without saving, except
  that the player stands still and the enemies wait 1.5 seconds.
- A duel is not saved move by move. Quitting during one starts the same duel again, with the same cards in the same
  order. It can't be avoided that way.
- The land is saved whole, and cards by id. A new version of the game can read an old save as long as its cards still
  exist and `FORMAT` in `src/session/campaignSave.js` is the same. A save it can't read is refused, not changed.
- The campaign's state is data only. An open window is the name of a page and its arguments, and what a duel changes
  is the name of an outcome and its arguments. Saving fails loudly if anything else gets in.

## 34.8 Dungeons

Lives in `src/session/dungeon.js`. Section 9 applies, with the web game's layouts (`DungeonGenerator.js`). These points
differ or were open:

- The player walks freely, as on the land (Section 34.2). Walls block, and a tile takes 0.35 seconds.
- The land stands still meanwhile. Nobody eats, and no town is attacked.
- Guards come for the player (the owner, 2026-12-29: walking around them made them pointless). One that is within 5
  tiles and can see the player gives chase, 1.2 times as fast as the player walks, and doesn't give up until the two
  have met or the player is out of the dungeon. It notices only when the player moves to another tile, so nobody is
  attacked while standing at the entrance. An enemy meets the player at 0.6 tiles, and there is no way around the duel.
- A chest opens once nobody is left in its room, and the first room has none. On the web, the first chest is free
  and comes back each time.
- Both staircases lead out. Leaving while enemies are left pays nothing beyond what was found. Once all are beaten,
  leaving pays the hoard: 20 to 59 gold, 1 or 2 gems and a rare card. Only that counts as clearing a dungeon. On the
  web, reaching the exit is enough, and pays nothing.
- Fortune spots and riddles (the owner, 2026-12-29, after the 1997 game):
  - Each dungeon has 2 fortune spots, shown as dice, on free floor out of sight of the entrance. Coming to one uses it,
    as with a chest. Of 9 equally likely results, 2 each are: 3 more life, 1 more card in the next duel there, or a foe
    with 4 less life in it. 1 each is: 3 less life (never below 1), 1 card less, or a foe with 4 more life. Life changes
    at once and stays. The others are held until the next duel in that dungeon, add up, and are lost on leaving.
  - Every third guard asks a card question first, with three answers: which of three spells costs the most, the power and
    toughness of a creature, or which of three creatures flies. A right answer removes the guard, with no gold. A wrong
    one starts the duel. The player can also fight without answering. There are no riddles on the land.
- The deck can't be changed inside, and World Magics can't be used, as on the web.
- The dungeon's rule (Section 9.5) holds in all its duels. The window at the entrance tells it, so the deck can still be
  changed, and so do the window before each duel and the corner of the table. A visit that was saved before
  2026-12-27 has no rule until the player comes back.
- Losing a duel leads back to the land with half the maximum life. What was found stays with the player.
- The dungeon is saved with everything in it (Section 34.7).

## 34.9 Ante

Section 26 applies. The player chooses it when a campaign starts, and it is off unless they do. They can change their mind
later (Section 34.5). These points differ or were open:

- These duels are never for ante: liberating a town (Section 25.4), the guardian of a ruin, and Arzakon. The window
  before the duel says whether something is at stake.
- Every duel in a dungeon is for ante.
- The window before the duel shows both stakes. They are the ones the duel is played for. On the web they are only examples.
- In a duel without ante, the ante cards in the deck stay out of it, as their text says.
- A staked card that is no longer in the deck is taken from the collection.
- With ante, the ante cards can turn up in the starting deck, as rewards and in shops.
- Darkpact may be declined. Bronze Tablet can't target a permanent the player owns and the opponent has stolen.
- A duel that breaks down takes nothing. A save from before ante is played without it.

## 34.10 Battlefields

Only what a duel looks like. Nothing here changes a rule. A duel's setup names its `field`:

- On the road: the land under the player, `PLAINS`, `FOREST`, `SWAMP`, `MOUNTAIN` or `ISLAND`.
- `INN` against a guest at an inn (Section 34.6).
- `CASTLE` at the five mages and Arzakon, with the mage's color in `fieldColor`. `DUNGEON` in dungeons.
- A single duel takes the land of the opponent's color, and a plain table for decks of several colors or none.

## 34.11 Sandbox

A single duel for trying cards out, as on the web. Lives in `src/session/sandbox.js`. The player picks up to 7 cards for the
opening hand, their deck, the opponent and whether it is for ante. The picked cards come on top of the deck, with lands to cast
them. Cards from the deck fill the hand up to 7. There is no mulligan. Ends where it began, with the same choices.
Cards and decks are those of the chosen card set (Section 8.4). Each set keeps its own hand and choices.

**Card tests.** `src/session/testDecks.js` lists sets of cards for the owner to check by hand: what to look for, both decks,
the player's starting hand and, if the test needs it, the opponent's. A test's hand has no limit of 7 and gets no lands added.
The sandbox offers them as "Card tests", and `--test=<id>` goes straight to one.

# Section 35 -- Ascent (Godot)

A short campaign along paths, asked for by the owner on 2026-12-24 as a first attempt. Applies to the Godot version only. Lives
in `src/session/ascent.js`. The numbers are in `src/session/ascentLevels.js`, first values to be tuned by playing.

## 35.1 The run

- Five acts, one in the land of each mage, in an order drawn when the run starts. The mage's castle ends the act.
- The player starts with 30 life, 40 gold, one scroll, and 29 cards of their color: 12 lands, 10
  creatures and 7 other spells. They are commons and uncommons that the game's opponents have in their own decks, without
  those that often have nothing to do, and a few more (`FIRST`). White and black always have seven good ones among them
  (`CORE`), because they lost far more first duels than the other colors. With Spectral Chaos that holds for blue, black and
  green (`DEALS`). Green has few useful spells there, so its deck can have more than 10 creatures.
- Before setting out, the player has one of three wishes (`GIFTS`): something simple (6 more life for good, 100 gold, forgetting
  2 cards, a full bag of scrolls, or half the life for enemies on the way in the first act), something for the deck (a rare
  card out of three, or 3 cards of a theme), and something with a price (a relic for 4 life, or a mage's relic for one defeat).
- Life carries over from duel to duel. A won duel gives 4 back, a camp 40% of the maximum, and a beaten mage all of it.
- A lost duel leaves half the maximum life, rounded up, and leads back to the stop before. The third defeat ends the run.
- Opponents have the life they have in a campaign for apprentices, times 0.5, 0.6, 0.7, 0.8 and 0.9 in the five acts. Mages count as if one more
  had been beaten in each act. Each castle's rule (`CASTLE_MODIFIERS`) applies. Karag's Inferno
  hurts only the player here (`sparesMage`), because he has much less life than in a campaign.
  He and Mortis start with 65% of the life of the other mages (`mageLife`).
- There is no ante, food, Arzakon or clock. Duels follow the rules of the card set (Section 8.4).
- A duel that breaks down counts for nothing and leads back to the stop before.
- Score: 500 for completing it, 100 for each mage, 25 for each lair, 10 for each other duel, 5 for each relic, 200 for
  Arzakon. Each ascension level adds 5% of the sum.
- Saved like a campaign (Section 34.7), in a file of its own. The end of a run removes it.

## 35.2 The map

- `src/session/ascentMap.js`. Eight steps lie between the shore and the castle (five until 2026-12-31), each with one to four stops beside each other.
  Four walks from the shore draw the paths. Paths meet and part, but never cross, and the first step always has a choice.
- The first step is a fight and the last a camp. Between them: fights 44%, ruins 22%, shops 14%, lairs 13% (from the third
  step on), camps 8% (from the fourth to the sixth) and chests 7%. Apart from fights, no kind follows itself. A land without a
  chest, a lair or a camp on the way gets one in the place of another stop, and there the last rule may not hold.
- Enemies are stronger from the middle of every second act on.
- Below each enemy, the map says which deck they play and how much life they start with, with the player's relics counted in.
- The player sees the whole act at once, and can only go where a path leads.

## 35.3 Stops

| Stop | What happens |
|---|---|
| Fight | Gold, a choice of cards, and a scroll in 40% of cases |
| Lair | The mage's henchman, with 4 more life before the act's factor. A relic, more gold, better cards |
| Castle | The mage. A choice of rare cards, then one of three of the mages' relics, or none. The last mage leaves one only if Arzakon follows |
| Chest | Gold and a relic, or a choice of cards once every relic is found |
| Shop | 5 cards, 2 relics for 75 gold each, 2 scrolls, and forgetting a card, which costs 15 gold more each time |
| Camp | Rest, or forget a card |
| Ruins | One of 14 events, most with a price or a risk. Each comes up once before any comes back. The old duelist turns the stop into a duel for a relic |

- **Cards to choose from fit the color the player started with** (owner's decision): 80% are of that color and the rest have none. A Mox
  only turns up in the player's color. Four in five are cards that opponents have in their own decks. This is what holds for
  the 55% of cards that don't come from a theme (Section 35.6).
- **A second color** (Spectral Chaos only). After the first mage, the player can choose one of the other four colors, or none.
  It brings 3 basic lands. From then on, the 80% are half of the first color, a quarter of the second, and a quarter of both
  together. Shops also have the land for the two, if the set has one. Themes and ascension levels stay those of the first.
- A choice is one of three cards, or none. If lands fall below 40% of the deck, a basic land comes with the new card,
  of the color that is shorter of them.
- **"Balance lands"** on the deck page is free, at any time between stops. It sets the basic lands to 40% of the deck and splits
  them by the colored mana in the costs of the cards. A color that is needed gets at least one if there is room, and a land
  for two colors counts for both. The land of ascension level 10 stays.
- The deck page also adds and takes out basic lands one by one, for free, of the player's colors and any other the deck has cards of.

## 35.4 Relics and scrolls

They take the place of the relics and potions such games have (owner's request).

- Relics (`RELICS`) work for the rest of the run. There are 14, each found once. They don't count for campaigns.
- The mages' relics (`GREAT_RELICS`) are stronger, and each has a drawback. There are 8:

| Relic | What it gives | What it takes |
|---|---|---|
| Crown of Insight | 2 more cards at the start of each duel | Opponents start with 4 more life |
| Giant's Heart | 15 more life | Camps don't heal |
| Merchant Prince's Seal | Shops cost half | No scrolls |
| Headhunter's Mask | Opponents start with a quarter less life | One defeat less |
| Chaos Prism | Each common becomes an uncommon or rare card, by chance | Half the gold |
| Blood Idol | 8 more life back after a won duel | 8 less life |
| Forbidden Codex | Rare cards turn up three times as often | One card less to choose from |
| Hermit's Bowl | 3 more life for good whenever the player could take a card and takes none | Shops sell no cards |

- Scrolls (`SCROLLS`) work once. The player carries up to 3. They are read before a duel, and healing also on the way.
  There are six: Fire (opponent starts with 5 less life, but at least 1), Insight (2 more cards), Calling (choose a card for the opening hand, no
  mulligan), Healing (12 life), Silence (a castle's rule does not apply) and Mist (past an enemy, but not a mage, without a reward).
- A scroll can't be read during a duel, because that would need new actions in `DuelCore.js`.

## 35.5 Ascension levels

Asked for by the owner, after Slay the Spire. They take the place of the campaign's difficulties.

- The player chooses a level from 0 to the highest they have opened. Completing the highest one opens the next. Each color
  opens its own, for each card set. They are kept in `records.json` (Section 34.7).
- A level has everything of those below it, too:

| Level | What it adds |
|---|---|
| 1 | Lairs are more common |
| 2, 17 | Enemies on the way start with 2 more life |
| 3, 18 | Guardians of lairs start with 3 more life |
| 4, 19 | Mages start with 4 more life |
| 5 | A quarter of the wounds stays when a mage has fallen |
| 6 | The player sets out with 5 life missing |
| 7 | A won duel gives 2 life back, not 4 |
| 8 | The rule of the mage's castle applies in the lairs of the act |
| 9 | Enemies get stronger one act earlier |
| 10 | The deck has a basic land of another color that can't be forgotten |
| 11 | One scroll less can be carried |
| 12 | Rare cards turn up half as often. A choice of only rare cards stays as it is |
| 13 | A quarter less gold is found |
| 14 | 5 less life |
| 15 | A camp heals 30% |
| 16 | Shops cost a quarter more |
| 20 | Arzakon waits behind the last mage, with his deck from the campaign and 40 life. Wounds heal before him as after any mage, and losing to him costs one of the three defeats |

## 35.6 Themes

- Each color has three themes a deck can be built around (`src/session/ascentThemes.js`): White has Soldiers, Wings and Blessings, blue
  Wings, Denial and Theft, black Horde, Blood and Grave, red Goblins, Burn and Dragons, green Giants, Growth and Auras.
- Spectral Chaos has others (`SPECTRAL_THEMES`): white Riders, Cloaks and Acolytes, blue The Deep, Storms and Riddles, black
  The Bog, Demons and Plagues, red Swordsmen, Embers and Stone and Scale, green Archers, Druids and Beasts.
- 45% of the cards on offer come from a theme. Each theme counts once, and once more for every card of it in the deck, so a deck tends
  to get more of what it has. The name of the theme is written below the card, and the deck page counts them.
- Only cards whose text the engine carries out are in a theme.

# Section 36 -- Card scripts

A card script is a list of steps in a card's data, for a spell or ability that only combines known actions. It was
approved by the owner on 2026-12-30 (`CARD_SCRIPT_LAYER_PROPOSAL.md`). A new card that the ops can describe is written
as a script, not as engine code.

## 36.1 Where a script sits

| On | Written as |
|---|---|
| A spell, or a creature entering | `effect: "script"`, `steps`, and `aim` if it has a target |
| An ability | `activated: { cost, effect: "script", steps, aim }`, or the same in `activatedAbilities` |
| A trigger | `effect: { type: "script", steps, aim, may, ask }` in `triggeredAbilities` |
| An Aura whose creature dies | `mod.whenHostDies`: steps |

A group is `{ each: aim }`, narrowed by `whose` (`caster`, `opponent`, `target`, `eventPlayer`), `other` (not the source), `keyword`, `without`, `color`, `tapped`, `nonbasic` or `bare` (not enchanted). `damage`, `destroy`, `bounce`, `pump` and `grantKeyword` take one.

An `amount` is a number, `x`, `sacrificedPower`, `sacrificedToughness`, `targetHand`, `targetValue` (its mana value), `eventAmount` (the damage that set off the trigger), `attackers`, or `{ count: group, times? }`. All amounts are counted before the first step. `damage` with `to: "eachPlayer"` counts for each player.

`moreTargets: n` on a spell allows up to n targets, and exactly that many with `exactTargets`. Each step for the target is for all of them that are still legal. `additionalCost` is `sacrificeCreature`, `sacrificeLand`, `discardRandom` or `payLifeX` (X is at least 1, and at least 1 life has to be left).

A spell with `effect: "counter"` can have `steps` too. They run once it has countered (Dismiss).

Costs, limits, timing, the stack and countering are those of any other spell or ability.

A trigger with an `aim` asks its controller for the target as it resolves (`aimTrigger`). A single legal target is taken without asking, unless `may` lets the player decline. `eventPlayer` is the player that the event was about, such as the one who cast the spell or whose upkeep it is. SIMPLIFICATION: the target is chosen on resolution, not as the trigger goes on the stack.

## 36.2 Aim and steps

`aim` is one of `any` (a creature or a player), `player`, `creature`, `land`, `artifact`, `enchantment`, `flyer`, `legend` (a legendary creature), `grounded` (a creature without flying), `nonblack`, `tappedCreature`, `blocker`, `blockedCreature`, `thing` (an artifact, creature or land), `permanent`, `ownThing` (one of those that the controller of the source controls), `attacker`, `itsBlocker` (a creature that blocks the source), `hurtCreature` (a creature with damage on it), `nonbasicLand`, `buriedCreature` (a creature card in any graveyard), `ownBuriedCard`, `ownBuriedCreature`, `ownBuriedArtifact`, `ownBuriedLand`, `ownBuriedInstant`, `ownBuriedSorcery`, `shadowed`, `shadowAttacker`, `firstStriker`, `trampler`, `ownCreature`, `foesEnchantment`, `artifactOrCreature`, `nontokenCreature`, `allured` (a creature with power up to the treasure counters on the source), `playerSpell` (a spell on the stack that targets only a player), `atSelf` (a spell or ability on the stack that targets only the source), `bountied` (a creature with a bounty counter), `accompanied` (a creature whose controller has another one). If the target
no longer fits it, or is protected from the source, the whole script does nothing.

| Op | Fields |
|---|---|
| `damage` | `to`: `target`, `caster`, `opponent`, or `{ each: "creature", keyword? }`; `amount` |
| `draw`, `gainLife` | `amount`; `who`: `caster` (default), `opponent`, `target` |
| `loseLife` | `amount`; `who` |
| `destroy` | `to`: `target`, or a group; `buried`: it can't be regenerated |
| `bounce` | `to`: `target`, `self`, or a group. To the owner's hand |
| `toLibraryTop` | `to`: `self` or `target`: a permanent, or a card in a graveyard |
| `regrow` | `to: "target"`: a card from a graveyard to its owner's hand |
| `mill` | `amount`; `who` |
| `regenerate` | `to`: `self` or `target`. `grows`: it gets a +1/+1 counter when it regenerates this way |
| `reanimate` | `to: "target"`: onto the battlefield under the caster's control. `while`: exiled once the source untaps or changes control |
| `sacrifice` | `amount`; `who`. That player chooses the creatures |
| `searchLand` | `amount` basic lands onto the battlefield; `tapped`; `may` stop early; `land`: any card with that land type instead |
| `bounceLater` | the creature that the source blocks returns to its owner's hand at end of combat. `to: "host"`: the enchanted creature and the Aura |
| `cantBlock` | `to: "target"`, this turn |
| `loot` | draw `amount`, then discard `discard` (1) |
| `discard` | `amount`; `who`. The player picks the cards, the AI discards at random. `picks: "caster"`: the caster sees the hand and chooses `amount` cards. `picks: "random"`: at random |
| `extraTurn` | `who` |
| `prevent` | `to: "target"`; `amount`: the next damage this turn. `grows`: each 1 prevented becomes a +1/+1 counter |
| `tap`, `tapOrUntap` | `to: "target"` |
| `pump` | `to`: `self` or `target`; `power`, `toughness`, until end of turn |
| `grantKeyword` | `to`; `keyword`, until end of turn |
| `addCounters` | `to`; `counter`; `amount` |
| `addMana` | `mana` |
| `createToken` | `token`; `amount` |
| `loseKeyword` | `to`; `keyword`, until end of turn |
| `hold` | `to: "target"`: tapped, and it doesn't untap for as long as the source stays tapped |
| `gainControl` | `to: "target"`: a permanent effect. `while: "enchanted"`: for as long as that creature is enchanted |
| `outOfTheFight` | `to: "target"`: untap it, and it neither deals nor is dealt combat damage this turn |
| `strikeInstead` | `to: "target"`: the source, if unblocked, deals its combat damage to that creature instead of the player |
| `passDamage` | `to: "target"`: the next 1 damage to the source is dealt to that creature instead |
| `preventCombat` | all combat damage this turn |
| `gatherCounters` | all +1/+1 counters go to the source |
| `sacrificeSelf` | the steps after it only happen if the source was still there |
| `thenAim` | `aim`, `steps`, `ask`: steps for a second target, which is chosen as the ability resolves |
| `cantAttack`, `mustAttack` | `to: "target"`, this turn |
| `animate` | `to: "target"`; `power`, `toughness`: also a creature of that size, a permanent effect |
| `digFor` | `find`: `white`, `land` or `basicLand`. Reveals cards from the library until that one: it goes to `to`, the others to `rest` |
| `fetchSame` | searches the library for a card with the source's name. `of: "target"`: with the name of the target |
| `returnLost` | the land of the event comes back from its owner's graveyard |
| `strikeItself` | `to: "target"` deals damage to itself equal to its power |
| `stopFighting` | `to: "target"` deals no combat damage this turn |
| `withdraw` | `to: "target"`: out of combat, and untapped |
| `protect` | `to`; protection from a color of the caster's choice until end of turn |
| `blockMore` | `to`; it can block an additional creature this turn |
| `guard` | prevents the next damage of a source of the caster's choice, to `to` or to anybody; `colors` limits the source |
| `chant` | within `thenAim`: all damage that a chosen source would deal to the first target this turn is dealt to the second |
| `mute` | `to: "target"`, a spell: it deals no damage this turn |
| `keepOnly` | `kinds`; `among`: each player chooses one permanent of each kind, and sacrifices the others |
| `giveOrders` | `to: "target"`, an opponent: chooses the creatures that attack on their next turn |
| `untap` | `to`: a permanent or a group |
| `recolor`, `becomeLandType` | `to: "target"`; `color` or `land`, until end of turn |
| `becomeCopy` | the source becomes a copy of the creature that entered, and keeps this ability |
| `exchangeWith` | `to: "target"`: exchange control of it and another permanent that shares a type (artifact or creature) |
| `swapSides` | the caster and the opponent gain control of each other's creatures until end of turn, untapped and with haste |
| `skipTurn` | the caster skips their next turn |
| `sacrificeAtCleanup` | the source is sacrificed in the next cleanup step |
| `counterIt` | counters the spell that set off the trigger |
| `turnAround`, `turnAway` | `to: "target"`: a spell on the stack gets another player, or another creature, as its target |
| `returnLand` | `who` returns a land to its owner's hand |
| `payOrSacrifice` | for each creature, its controller pays {1} or sacrifices a permanent |
| `cache` | draw `amount`, then put two cards from the hand both on top or both on the bottom of the library |
| `intuition` | reveal `amount` cards from the library. The opponent chooses the one for the hand, and the rest go to the graveyard |
| `exileLands` | exile any number of land cards from the library |
| `ransack` | `amount` cards from the top of the target's library: any number to the bottom, the rest on top, in any order |
| `foretell` | look at the top card of the opponent's library, which may go to the bottom |
| `look` | `who`: look at the top card of that player's library |
| `dance` | the top creature card of the caster's graveyard onto the battlefield with haste, exiled at the next end step |
| `exile` | `to`: a permanent |
| `ransom` | `to: "target"`; `price`: its controller pays that mana, or it and the source are exiled |
| `cannibalize` | the caster exiles one of two targets, and the other gets two +1/+1 counters |
| `feed` | the caster may sacrifice a creature for a +1/+1 counter on the source, which otherwise loses one |
| `extinguish` | destroys all creatures of a creature type of the caster's choice |
| `livingDeath` | creature cards in graveyards and creatures on the battlefield trade places |
| `madden` | non-Wall creatures of the active player attack this turn if able, or are destroyed at the end step |
| `shedHand` | the caster discards any number of creature cards, for two +1/+1 counters on the source each |
| `cardToTop` | `who` puts a card from their hand on top of their library |
| `coinFlip` | `win`, `lose`: the steps for each result |
| `flipForBlockers` | a flip for each blocking creature. If it is won, that creature deals no combat damage this turn |
| `doom` | `to: "target"`: destroyed at the beginning of the next end step |
| `cantBlockSource` | `to: "target"` can't block the source this turn |
| `noRegeneration` | `to: "target"` can't be regenerated this turn |
| `deadshot` | the first target is tapped and deals damage equal to its power to the second |
| `assassinate` | the opponent chooses a creature, and a coin flip decides which of the two is destroyed |
| `infest` | destroys all creatures of the target player, who gets `amount` tokens for each that died |
| `pandemonium` | the controller of the creature that entered may have it deal damage equal to its power to any target |
| `paroxysm` | the enchanted creature's controller reveals a card: a land destroys the creature, anything else gives it +3/+3 |
| `sacrificeUnless` | sacrifice `amount` lands of the type `land`, or the source |
| `newHand` | `who` discards their hand and draws as many cards |
| `destroyAndDefect` | `to: "target"` is destroyed, and its controller gains control of the source |
| `skipUntap` | the source doesn't untap during its controller's next untap step |
| `mustBlock` | `to: "target"`: it blocks this turn if able. `me`: it has to block the source |
| `lureBlock` | the defending player chooses the creature that has to block the source |
| `putLand`, `manabond` | a land card from the hand onto the battlefield; all of them, and then the hand is discarded |
| `lookTop` | the top `amount` cards of the library, put back in any order |
| `sortTop` | reveal the top `amount` cards; lands to hand, the rest to the graveyard |
| `tutorCreature` | a creature card from the library to the hand |
| `reap` | up to one card from the graveyard to hand for each black permanent of the opponent |
| `lend` | `to` gets the `ability` until end of turn |
| `stash`, `unstash` | exiled by the source, and returned by it |
| `defect` | the opponent gains control of the source |
| `grind` | mill two, and again while both share a color |
| `excavate`, `sculpt`, `vhati` | Excavator, Flowstone Sculpture, Vhati il-Dal |
| `echo`, `lobotomy`, `grimoire`, `rack` | Echo Chamber, Lobotomy, Phyrexian Grimoire, Scroll Rack |
| `devour`, `diamond`, `guild` | the choices as Dracoplasm, Mox Diamond and Volrath's Laboratory enter |
| `labToken` | a token of the chosen color and creature type |

`to: "subject"` is the card that the event is about: what was dealt damage, or what died. `who: "victim"` is the controller of
what was dealt damage.

An `amount` is a number, or `"x"` for the X that was paid. The set of ops is closed: adding one changes this table and
`src/data/cardScripts.js`. A card that needs something the ops can't say stays in code.

An entry of `activatedAbilities` with a script can cost more than mana and {T}: `price` names a kind in `ABILITY_PRICES`
(`DuelCore.js`), such as `creature`, `twoCreatures`, `forest`, `landCard`, `randomCard` or `wholeHand`, and `life` is an amount
of life. The player picks what to give up, except for `randomCard` and `wholeHand`.

## 36.3 Who reads a script

| What | File |
|---|---|
| The list of ops, and the check that every card's scripts are well formed | `src/data/cardScripts.js` |
| Running it | `src/engine/core/scripts.js` |
| The AI | `src/engine/aiCards.js`, `AI.js` |
| What the Godot duel offers, and when it stops for it | `src/session/cardSupport.js` |

## 36.4 Shadow, Slivers, Spikes, en-Kor and the two-color lands

- **Shadow** (`KEYWORDS.SHADOW`): blocks and is blocked only by creatures with shadow (`canBlockDuel`). `blocksShadow` is for those that
  can block it anyway, such as Heartwood Dryad.
- **Slivers** are lords that include themselves (`lordItself`). `lordSideAbility` gives an activated ability to every Sliver, and a
  creature can have several of them, each marked `fromLord`.
- **Spikes** pay with +1/+1 counters: `removes: "P1P1"`, `removeCount` for more than one. Spike Rogue's `price: "creatureCounter"`
  takes the counter from any creature of its controller. Whoever has no toughness left dies at once.
- **En-Kor** have `passDamage`. The engine applies these before other damage shields.
- **Two-color lands**: `restsAfterMana` (Thalakos Lowlands) doesn't untap in the next untap step after colored mana, `tapPain` (Caldera Lake and
  the lands that enter tapped) deals 1 damage for colored mana. Automatic payment takes their colorless mana first.
- **Simplifications:** the second target of Phyrexian Splicer is chosen on resolution. Shadow that a lord gives doesn't count for Dauthi
  Warlord. Shaman en-Kor's second ability only helps creatures of its controller.

## 36.5 Buyback

`buyback` on an instant or sorcery is an additional cost that its caster may pay: `{ mana: "3" }`, `{ life: 4 }`, `{ life, random }` (life and
cards discarded at random), `{ land: 1 }` (a sacrifice) or `{ cards: 2 }` (a discard). If it was paid, the spell returns to its owner's hand as it
resolves. Countered, or with all of its targets gone, it goes to the graveyard as usual.

- `CAST_SPELL` carries `buyback`: the list of lands or cards that are given up, empty for the other prices. Without it, no buyback is paid.
- `cheapensBuyback` (Memory Crystal) takes {2} off a buyback that costs mana, for everyone.
- The AI pays when nothing better is left to cast with the mana. It keeps its last lands, and its life when that is low (`buyingBack` in
  `AI.js`, `buybackFuel` in `aiCards.js`).
- **Simplifications:** life can be paid only if some is left. When Whim of Volrath ends, other changes to that card's words from the same turn end too.

## 36.6 Rules that came with the white cards of Tempest

- **Becomes the target:** the event `ON_TARGETED` is emitted for each permanent that a spell or ability newly put on the stack targets
  (`targeted` in `DuelCore.js`).
- **Lasting effects of permanents**, each a field on the card: `teamBlocksMore` (High Ground), `dazzles` (Light of Day: creatures of that color can't
  attack or block), `wallsAttack` (Rolling Stones), `landLimit` (Limited Resources), `nets` (Wall of Nets), `studiesForDraws` (Pursuit of Knowledge).
- **`price: "cardOnTop"`** is a card from the hand, put on top of its owner's library.
- **Oracle en-Vec:** `state.orders` holds the chosen creatures until the end step of that player's next turn.
- **"You may" as a creature dies:** the ability still resolves after the source has left the battlefield.
- **Simplifications:** the second target of Kor Chant is chosen on resolution. Scapegoat needs at least one target.

## 36.7 Rules that came with the blue cards of Tempest

- **`attackTax`** (Propaganda): each attacker costs its controller that much mana. It is paid as the attacker is declared, from the pool first and
  then from untapped lands, and then from artifacts such as a Mox (`attackPriceOf`, `paidToAttack`). `paidAttackers` says how many can be paid for.
- **`mod.curse`** (Volrath's Curse): the creature can't attack, block or use its activated abilities, mana abilities included (`curseOn`,
  `isHushed` in `core/lands.js`). `hostControllerOnly` marks the ability that only the creature's controller may activate.
  SIMPLIFICATION: that ability doesn't use the stack.
- **Interdict** (`counterActivated`) also keeps the permanent's activated abilities from being activated until end of turn (`hushed`).
- **A trigger with `price` and `offer`** (Equilibrium) asks its controller for the mana as it resolves, and then for the target.
- **Lasting effects of permanents**, each a field on the card: `mirrorsFoes` (Escaped Shapeshifter), `flashesAuras` (Rootwater Shaman), `creaturesSleep`
  (Intruder Alarm), `sleepsAgainst` (Walking Dream), `unblockableAlone` (Dream Prowler). `castOnly: "anotherSpell"` is Skyshroud Condor's limit.
- **Costs:** `additionalCost: "discardCreaturesX"` (Aether Tide), `price: "untappedCreatures"` (Tradewind Rider taps two) and `price: "anyPermanent"`.
- **Entering as a copy** chooses a permanent without targeting it, so it sets off no "becomes the target" trigger.
- **Simplifications:** the second permanent of Legerdemain is chosen on resolution. Precognition always shows the card.

## 36.8 Rules that came with the black cards of Tempest

- **Abilities in the graveyard:** an ability with `zone: "gy"` (Carrionette) can be activated only while its card is in its owner's graveyard.
- **Mana that depends on something** (`abilityManaWith`): `twicePerValue` is twice the target's mana value (Plaguebearer), and `perCounter` is
  {1} for each counter of a kind on the source (Skeleton Scavengers).
- **Costs:** `additionalCost: "discardCardsX"` (Abandon Hope; `action.discards` holds the cards) and `toHand` (Recurring Nightmare returns to its
  owner's hand).
- **Times:** `castOnly: "ownEndStep"` (Necrologia) and the ability time `foesTurnBeforeCombat` (Maddening Imp).
- **Coffin Queen:** the creature carries `raisedBy`. Once she is untapped, gone or under another player's control, its exile goes on the stack
  (`queenStirs`).
- **Damage events:** `ON_CREATURE_DAMAGED` is emitted if any permanent watches for it (Death Pits of Rath). Damage outside of combat emits
  `ON_DAMAGE_DEALT` if its source has a trigger for damage to a creature (Pit Spawn, Bellowing Fiend).
- **`powerPer`** on an Aura: +1/+0 for each counter of that kind on the Aura (Endless Scream).
- **`paysAnyLife`** (Minion of the Wastes): any amount of life as it enters.
- **Simplification:** if only one target of Cannibalize is left on resolution, an opponent's creature is exiled, and the caster's own gets the counters.

## 36.9 Rules that came with the red cards of Tempest

- **Coin flips** (`flipFor`): every flip goes through one function in `DuelCore.js`. The state keeps the last 200 flips in `coinFlips`,
  each with its player, its result and the card. That list is only there to show them, and no rule reads it.
- **Doubled damage** (`raised`, `furnaces`): each Furnace of Rath doubles all damage.
- **Divided damage** (`dividesX`): Rolling Thunder names a target once for each 1 damage that it is dealt.
- **Not alone** (`needsCompany`): a Mogg Flunkies that is the only attacker or blocker goes back as the declaration ends, and the screen
  refuses it before that.
- **Attack conditions** (`attackBan`): Mogg Conscripts needs a creature spell cast this turn, and Monstrous Hound more lands than the
  defending player.
- **Costs:** `discardCreaturesX` and `discardLandsX` discard X cards of a kind (Scorched Earth).
- **Simplification:** with Mogg Assassin, the opponent chooses their target as the ability resolves, and not when it is activated.

## 36.10 Rules that came with the green cards of Tempest

- **Forced blocks** (`mustBlock`): `true` means the creature blocks an attacker if it can. An id means it has to block that
  attacker (Trumpeting Armodon, Crashing Boars), and may not block another one if it can block the named one.
- **One blocker** (`oneBlockerOnly`): only one creature can block Charging Rhino.
- **Enchanted creatures** (`calmsEnchanted`): with Song of Serenity they can't attack or block.
- **Dividing counters** (`divides`): Elven Rite names a target once for each counter that it gets.
- **Uncounterable** (`uncounterable`): a counterspell resolves, and Scragnoth stays on the stack.
- **Hand size and draw step:** `handSizeSet` sets the maximum hand size (Recycle), and `skipsDraw` skips the draw step.
- **Entering tapped** (`entersTappedAll`): with Root Maze, artifacts and lands enter tapped.
- **First main phase** (`ON_FIRST_MAIN`): Eladamri's Vineyard adds its mana then.
- **Simplification:** the cards of Reap are chosen as it resolves, up to the number of black permanents of the opponent.
  The AI leaves the order of Mirri's Guile as it is.

## 36.11 Rules that came with the artifacts, lands and multicolor cards of Tempest

- **Held in exile** (`heldBy`): Cold Storage and Portcullis mark what they exile, and `unstash` gives it back.
- **Costs of abilities and spells:** `heartens` (Heartstone) takes {1} off an ability of a creature, never below one mana.
  `raisesSpells` (Sphere of Resistance) adds {1} to every spell.
- **Reflecting Pool** (`reflects`): it makes the colors that the other lands of its controller make.
- **Forced attacks and blocks:** with Magnetic Web, creatures with magnet counters attack together and block each other's
  side. `blocksIfAble` (Watchdog) blocks in every combat.
- **Counters as a cost** (`removeAll`): the ability removes all of them, and `perRemoved` counts them.
- **Untapping** (Static Orb): while it is untapped, each player untaps no more than two permanents.
- **Simplification:** the creature of Echo Chamber is chosen as the ability resolves, not as a target when it is activated.
  Reflecting Pool counts only colors and colorless that another land can make now, and not another Reflecting Pool's.

## 36.12 Rules that came with the last cards of Tempest

- **Keepers** (`only`): the ability can be activated only while the opponent has more of the measure (`TIMES` in `DuelCore.js`).
- **Oaths** (`outdone`): at each player's upkeep, the player who is behind gets the effect. `outdone` in `core/state.js` compares
  creatures, lands, life, cards in hand and creature cards in the graveyard.
- **Licids** (`licid`, `unlicid`): the creature becomes an Aura on the target. Its controller gets an ability that ends the effect,
  which resolves without the stack (`special`).
- **Humility:** every creature is a 1/1 with no abilities. Counters and boosts count on top of that.
- **Aluren:** creature spells with mana value 3 or less cost nothing for both players and can be cast at instant speed.
  Taxes still apply.
- **Dream Halls** (`halls` on `CAST_SPELL`): instead of the mana cost, the caster discards another card that shares a color.
  X is then 0. Buyback and taxes are still paid.
- **Invasion Plans:** all creatures block if able, and the attacking player declares the blocks.
- **Volrath's Shapeshifter** (`shifts`): while the top card of its controller's graveyard is a creature, it is a copy of that card
  and keeps its discard ability.
- **Duplicity** (`hoardedBy`): the cards it holds are face down in exile, hidden from both players, until they come to hand.
- **Ertai's Meddling:** the spell waits in exile for X upkeeps of its caster and then goes back on the stack with the same
  targets. If its target is gone, it does nothing.
- **Booby Trap** (`search`): the player writes the name of any card other than a basic land and picks it from the matches.
- **Simplifications:** the AI names the card that there are most of among the cards in the player's library and hand. With
  Dream Halls, a spell with X asks for X first, and X is then 0. The choice of Dream Halls and the AI's blocks under Invasion
  Plans are made in `src/session/duelFlow.js`, not in `AI.js`, so the AI of the web game does neither.

# 37. Numbers in texts

Negate, Numerical Hack and Some Enchanted Evening change signs and numbers in the texts of other cards
(`src/engine/core/numbers.js`). A number can change only if the engine reads it from the card's data. The others stay as
printed, both in the text and in play, so a text never says what the game won't do.

- **Read from data today:** a power and toughness pair in `mod`, `mod.boostsGoblins`, `activated`, an ability's `by` or a
  `pump` step, and the `amount` or `count` of a script step.
- **Also read from a table** (`src/data/cardNumbers.js`): the numbers of enchantments, instants and sorceries that their
  code used to hold.
  The code reads them with `numberOn` and `pairOn`, which give the printed number until something changes it. A word
  marked `false` there is no number of the effect ("choose one", reminder text) and is never changed.
- **Negate** can only swap a sign that is printed, so it isn't offered a plain number.
- **Stays as printed:** the mana a card adds (Mana Flare, Spectral Growth, because automatic payment counts on one),
  mana symbols in a cost (Power Artifact), the size of a counter (Spirit Shackle, Virus, Injury, Takklemaggot), an
  ability that a land or a new permanent carries (Forbidden Lore, Takklemaggot after its host dies), and words that
  are no amount ("0 or less life", "two creatures" of Fusion and Semaphore, reminder text).
- **Spells** can be changed while they are on the stack: damage, cards drawn, life and boosts. The card reads as printed
  again once it has left the stack. Still as printed there: spells whose number also counts targets or modes (Plasma Balls,
  Grenade, Orcish Flamethrower, Blood Lust), a boost with an X in it, Mind Bomb, Rebirth, Rapid Fire, Channel and Multichannel, how many cards to look
  at (Visions, Natural Selection, Sayer's Influence, Unruly Summons), and what a card does from the hand (Psychic Purge).
- **Negate** (`textChange: "sign"`) swaps one sign. **Numerical Hack** (`textChange: "raise"`) adds 1 to every copy of one
  number, and is offered only for a number that the engine reads in every place. Both go the way of Color Hack
  (`effect: "colorHack"`): the change is chosen as the spell is cast, and lasts until the card leaves.
- **Some Enchanted Evening** doubles the numbers of every enchantment while one is out, once however many there are.
  `eveningFalls` applies and undoes this after each action. A later Negate or Numerical Hack changes the doubled number
  and isn't doubled itself: +1 is +2, and then +3. Without the Evening it is +2, the printed +1 raised once.
- The AI changes permanents in its own main phase, and spells on the stack, the player's or its own (`bestSpellNumber` in
  `aiCards.js`). It resolves the stack both ways, plays out a fight whose blocks are made, and casts the card if that wins
  more than a card in hand is worth. To a spell of its own it only responds with these two cards.
- SIMPLIFICATION: all three change only the numbers listed above.
- Stages: 1 is the mechanism and the three cards. 2 moves the numbers of the other enchantments into data. 3 does the same
  for common spells: damage, cards drawn, life and boosts. All three are done.

## 36.13 Rules that came with step 1 of Urza's block

- **Counted mana** (`manaPer`): Gaea's Cradle, Serra's Sanctum, Priest of Titania, Rofellos and Metalworker. `tally` counts,
  `manaPerTap` and `manaFor` use it. SIMPLIFICATION: Metalworker reveals all artifact cards.
- **Counted power and toughness**: Beast of Burden, Multani, Treefolk Seedlings, Yavimaya Enchantress and Radiant
  (`CDA_EVALUATORS`). SIMPLIFICATION: "+1/+1 for each" is counted with the base values.
- **Revealing** (`reveal`): the number of cards is chosen with the slider, and the card's other steps read it as x.
  The first matching cards of the hand are the ones named in the log.
- **Sacrificing any number** (`sacrificeAny`): one permanent at a time, until "Done". Landslide, Last-Ditch Effort, Reprocess.
- **A card from a hand** (`discard` with `only`, `persecute`): the hand is written to the log.
- **All cards of one name** (`purge`): from the graveyard, hand and library of the controller, who then shuffles.
  SIMPLIFICATION: all of them are exiled, none are left behind.
- **Becoming a creature until end of turn** (`animateTurn`): the lands of Urza's Legacy and Chimeric Staff. Lurking Evil
  stays a creature, and its cost is half the controller's life, rounded up (`halfLife`).
- **Effects on everything**: `globalTypeEffect` can give protection (Absolute Law and Grace), and `noBlocks` stops every
  block (Bedlam).
- Also: `counterUnless`, `takeBack`, `switchSize`, and control of any permanent (`controlPermanent`, Confiscate).

## 36.14 Cycling and echo (step 2 of Urza's block)

- **Cycling** (`cycling`, action `CYCLE`): the cost is paid and the card discarded, and the draw is an ability on the
  stack. It can be done whenever the player could cast an instant. Fluctuator takes {2} off (`cheapensCycling`,
  `cyclingCost`). In the duel a card in hand that can be cycled asks "choose one" (`playOrCycle` in `duelFlow.js`), with
  the cast or the land drop as the other choice.
- **Echo** (`echo`): at the first upkeep of a controller after the permanent came under their control, they pay the cost
  or sacrifice it (`echoSeenBy`). A permanent that leaves and comes back owes it again. SIMPLIFICATION: control that is
  lost and returned before that player's next upkeep doesn't make it owed again.
- **Runes of Protection** work as the Circles of Protection do, with {W}.
- SIMPLIFICATIONS: Cloud of Faeries untaps only its controller's lands; Raven Familiar puts the other cards on the bottom
  in the order they were in.
- Also: `impulse`, `payOrLose` (Power Taint), `rally` (Thran Weaponry), `decay`, `repopulate`, `brand`, and the trigger
  condition `asleep` (Veiled Serpent).

## 36.15 Taking back a Black Lotus or Lotus Petal (owner, 2027-01-01)

A Lotus sacrificed for mana can be taken back like a mana tap, until the mana is used or the step changes
(`sacrificeKept` in `DuelCore.js`). The card returns to the battlefield and the mana goes. It can't be taken back
if anything else happened because it left the battlefield.

## 36.16 Rules that came with step 3 of Urza's block

- **An attached Aura that goes to the graveyard leaves the battlefield** like anything else, so Rancor and its like
  return to hand (`auraBuried`).
- **Sacrificed sources** are counted as they were: "X is the number of verse counters on this enchantment".
- **Sleeping enchantments** (`wake`, `sleep`): a creature and no longer an enchantment. Those that wake from how things
  stand (`wakesWhen`: Hidden Predators, Lurking Jackals, Opal Avenger, Veiled Crocodile) use the stack once.
  SIMPLIFICATION: for Hidden Herd and Hidden Stag, a land that enters counts as played.
- **"Up to X targets"** (`upTo`: Recantation, Rumbling Crescendo, Serra's Liturgy, Vile Requiem, Serra's Hymn).
  SIMPLIFICATION: they are chosen one at a time as the ability resolves. What can't be targeted can't be chosen.
- Also: `keepOrSacrifice` (Slow Motion, Veiled Apparition), `counterTarget` (Rewind), `discard` with `upTo`
  (Discordant Dirge), `perGrowth` (Momentum).

# End of SYSTEMS v1.12

## 36.17 Rules of the white cards of Urza's block with code of their own

- **Pariah:** damage that would be dealt to the Aura's controller is dealt to the enchanted creature instead.
- **Worship:** the life floor of 1 holds only while the controller has a creature (`lifeFloorNeedsCreature`).
- **Opalescence:** each other non-Aura enchantment is a creature with the size of its mana value. An enchantment that
  pumps creatures pumps itself once it is one.
- **Cards that return enchantments** (Replenish, Academy Rector, Flicker): an Aura arrives only if there is something
  that it can enchant, and its controller chooses what.
- **Humble and Soul Sculptor:** the creature loses all abilities. Soul Sculptor's lasts until a creature spell is cast.
- **Waylay:** the Knights are exiled at the next cleanup step.
- SIMPLIFICATION: Tethered Griffin's sacrifice and Serra Avatar's return to the library happen at once, without the
  stack.
- SIMPLIFICATION: for Sanctimony, any tapping of a Mountain counts, as for Lifetap.

## 36.18 Rules of the blue cards of Urza's block with code of their own

- **Arcane Laboratory:** a player who has cast a spell this turn can't cast another (`castableNow`). Lands aren't spells.
- **Energy Field:** damage from a source that its controller doesn't control is prevented. It is sacrificed when a card
  goes to its controller's graveyard.
- **Back to Basics:** nonbasic lands don't untap in their controllers' untap steps.
- **Somnophore:** the creature stays tapped for as long as Somnophore is on the battlefield.
- **Fatigue:** the player skips their next draw step.
- SIMPLIFICATION: Gilded Drake's creature, and what Donate gives, are chosen as the ability or spell resolves.
- SIMPLIFICATION: Energy Field's sacrifice happens at once, without the stack.

## 36.19 Rules of the black cards of Urza's block with code of their own

- **Contamination:** a land tapped for mana makes one {B}, whatever it made before (`contaminated` in `core/lands.js`).
- **Engineered Plague:** the type is chosen as it enters, and creatures of that type get -1/-1.
- **Treacherous Link:** damage to the enchanted creature goes to its controller.
- **Planar Void:** a card that goes to a graveyard is exiled at once (`ownRules`).
- **Diabolic Servitude:** it remembers the creature that it brought back, and the two leave together.
- **Apprentice Necromancer:** the creature has haste and is sacrificed at the next end step.
- SIMPLIFICATION: Planar Void's exile happens at once, without the stack.
- SIMPLIFICATION: Carrion Beetles, Gilded Drake and Victimize's sacrifice choose their cards as they resolve.

## 36.20 Rules of the red cards of Urza's block with code of their own

- **Falter:** creatures without flying can't block this turn, including ones that arrive later.
- **Okk:** it is taken out of the attack or the block unless a creature with greater power attacks or blocks too.
- **Viashino Bey:** when attackers are locked in with it among them, every other creature that can attack joins.
- **Outmaneuver:** the attacker deals its damage to the player, and its blockers still deal theirs to it.
- **Sulfuric Vapors:** a red instant or sorcery deals 1 more damage to each permanent or player.
- **Covetous Dragon:** it is sacrificed when its controller has no artifacts (`ownRules`).
- SIMPLIFICATION: Parch always deals 4 damage to a blue creature.
- SIMPLIFICATION: Molten Hydra's counters come off as the ability resolves.
- SIMPLIFICATION: Goblin Welder's artifact card is chosen as the ability resolves.

## 36.21 Rules of the green cards of Urza's block with code of their own

- **Argothian Wurm:** each player, the one whose turn it is first, may sacrifice a land to put it on top of its owner's library.
- **Carpet of Flowers:** in each of its controller's main phases, once a turn.
- **Crosswinds:** -2/-0 in layer 7c for whatever has flying after layer 6.
- **Compost, Emperor Crocodile:** checked after every action (`ownRules`).
- **Fertile Ground:** `TAP_LAND` takes a second letter in `mana` for the color of the extra mana.
- SIMPLIFICATION: Fertile Ground's extra mana has the land's color when the land is tapped by hand. Casting picks the
  color it needs.
- SIMPLIFICATION: Lone Wolf and Thorn Elemental ask when they are blocked, as a triggered ability.
- SIMPLIFICATION: Argothian Elder untaps up to two lands of its controller, chosen as the ability resolves.

## 36.22 Rules of the artifacts and lands of Urza's block with code of their own

- **Angel's Trumpet, Thran Lens, Crosswinds, Thran Golem:** continuous effects in `layers.js`.
- **Damping Engine:** its ability is open to either player and costs nothing. The permanent is chosen as it resolves.
- **Urza's Armor:** 1 less of each damage to its controller. Loss of life is not damage.
- **Claws of Gix:** the permanent is sacrificed as a cost, as with Goblin Bombardment.
- **Storage Matrix:** the active player chooses the type in the untap step. The AI takes what is worth the most.
- **Temporal Aperture:** the revealed card may be played until end of turn, whenever its type allows, while it is on top.
- **Thran Turbine:** its mana can't be spent to cast spells (`noSpellMana` on the player).
- **Caltrops:** one trigger for each attacker (`ON_CREATURE_ATTACKS`).

## 36.23 The four cards of Urza's block that needed a decision

- **Abundance:** before each draw its controller chooses to draw, or to find a land or a nonland card.
- **Defensive Formation:** its controller divides each attacker's damage among its blockers, in the damage window that
  banding uses. None of it goes to the player.
- **Scrying Glass:** the player chooses a number (1 to the opponent's hand size, at least 3) and then a color.
- **Telepathy:** the opponent's hand is shown, face up at the top of the table.
- **Abundance** also lets its controller order the cards it passed over.
