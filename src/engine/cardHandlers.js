// src/engine/cardHandlers.js
// Custom card effect handlers ? per design spec S7.2.
//
// Cards that cannot be expressed by effectSchemas.js get a handler here.
// DuelCore checks CARD_HANDLERS[card.name] before falling through to
// the data-driven effect resolver.
//
// Priority: CARD_HANDLERS > EFFECT_SCHEMAS > resolveEff switch cases
//
// Handlers receive a read-only-style state snapshot, the card instance,
// and the resolved targets array. They return new GameState (pure).
// No imports from DuelCore to avoid circular dependencies ? state ops inline.

import KEYWORDS from '../data/keywords.js';

// --- HELPERS (local ? no DuelCore import) ------------------------------------

function addLog(state, text, type = 'effect') {
  return { ...state, log: [...state.log.slice(-100), { text, type, turn: state.turn }] };
}

// --- CARD HANDLERS ------------------------------------------------------------

export const CARD_HANDLERS = {
  // Black Lotus has no entry here on purpose. Its mana ability is handled by
  // the addMana3Any path in DuelCore.js (ACTIVATE_ABILITY -> pendingLotus ->
  // CHOOSE_LOTUS_COLOR). A former entry here ran when the Lotus *spell*
  // resolved and set pendingLotus with no pendingLotusIid and no picker open,
  // which hung End Turn forever. See docs/MECHANICS_INDEX.md, Bug Fix:
  // Black Lotus Resolve Stale pendingLotus.

  // Ancestral Recall and Timetwister have no entry either. Their cases in resolveEff draw with
  // drawD, which Underworld Dreams, Fasting and Aladdin's Lamp depend on.

  // Time Walk: take an extra turn.
  'Time Walk': {
    onResolve: (state, card, _targets) => {
      const caster = card.controller || 'p';
      const ns = { ...state, [caster]: { ...state[caster], extraTurns: (state[caster].extraTurns || 0) + 1 } };
      return addLog(ns, `${caster} takes an extra turn!`, 'effect');
    },
  },

  // Clone has no entry here: it is a copy like Vesuvan Doppelganger (COPIERS in DuelCore.js).

  // Rock Hydra: enters with X +1/+1 counters (xVal = the X from casting).
  // Fires after Rock Hydra enters bf.
  'Rock Hydra': {
    onResolve: (state, card, _targets, xVal) => {
      const controller = card.controller || 'p';
      const ns = { ...state, [controller]: { ...state[controller], bf: state[controller].bf.map(c =>
        c.iid === card.iid ? { ...c, counters: { ...c.counters, P1P1: xVal || 0 } } : c
      )}};
      return addLog(ns, `Rock Hydra enters with ${xVal || 0} +1/+1 counters.`, 'effect');
    },
  },

  'Transmute Artifact': {
    onResolve(state, card, _targets) {
      const caster = card.controller ?? 'p';
      const arts = state[caster].bf.filter(c => !!c.type?.includes('Artifact'));
      if (!arts.length) {
        return addLog(state, 'Transmute Artifact fizzles — no artifact to sacrifice.', 'effect');
      }
      return { ...state, pendingTransmuteSacrifice: { caster } };
    },
  },
};

export default CARD_HANDLERS;
