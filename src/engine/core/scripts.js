// src/engine/core/scripts.js
// Runs a card script: the steps that a spell, ability or trigger has in its card's data (docs/SYSTEMS.md S36).
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { everyone, hasKw, isArt, isCre, isEnch, isLand } from './cardTypes.js';
import { buffed, burn, createToken, destroyIfAble, fizzles, foeOf, gainsLife } from '../DuelCore.js';
import { addCounters, checkDeath, dlog, drawD, getBF, hurtCreatures, isProtectedFromSource } from './state.js';

const isPlayer = id => id === 'p' || id === 'o';
const KINDS = { creature: isCre, land: isLand, artifact: isArt, enchantment: isEnch };

/** Is this still something the aim allows? */
function fits(state, aim, id, card) {
  if (isPlayer(id)) return aim === 'any' || aim === 'player';
  const target = id && getBF(state, id);
  if (!target || aim === 'player' || isProtectedFromSource(target, card, state)) return false;
  return (aim === 'any' ? isCre : KINDS[aim])(target);
}

const OPS = {
  damage(state, { to }, { card, caster, tgt, amount }) {
    if (to?.each) {
      const hit = everyone(state).filter(c => KINDS[to.each](c) && (!to.keyword || hasKw(c, to.keyword, state)));
      return hurtCreatures(state, hit, amount, card);
    }
    return burn(state, card, { target: tgt, caster, opponent: foeOf(caster) }[to], amount);
  },
  draw: (state, { who = 'caster' }, { caster, tgt, amount }) => drawD(state, { caster, opponent: foeOf(caster), target: tgt }[who], amount),
  gainLife: (state, { who = 'caster' }, { card, caster, tgt, amount }) => gainsLife(state, { caster, opponent: foeOf(caster), target: tgt }[who], amount, card),
  destroy: (state, _, { card, tgt }) => (getBF(state, tgt) ? destroyIfAble(state, getBF(state, tgt), card) : state),
  pump(state, { to, power = 0, toughness = 0 }, { card, tgt }) {
    const c = getBF(state, to === 'self' ? card.iid : tgt);
    if (!c) return state;
    const signed = n => (n < 0 ? `${n}` : `+${n}`);
    return checkDeath(dlog(buffed(state, c.iid, { power, toughness }), `${c.name} gets ${signed(power)}/${signed(toughness)} until end of turn.`, 'effect'));
  },
  grantKeyword(state, { to, keyword }, { card, tgt }) {
    const c = getBF(state, to === 'self' ? card.iid : tgt);
    return c ? dlog(buffed(state, c.iid, { keywords: [keyword] }), `${c.name} gains ${keyword.toLowerCase().replace('_', ' ')} until end of turn.`, 'effect') : state;
  },
  addCounters(state, { to, counter }, { card, tgt, amount }) {
    const c = getBF(state, to === 'self' ? card.iid : tgt);
    return c ? checkDeath(dlog(addCounters(state, c.iid, counter, amount), `${c.name} gets ${amount} ${counter} counter(s).`, 'effect')) : state;
  },
  addMana(state, { mana }, { card, caster }) {
    const pool = { ...state[caster].mana };
    for (const color of mana) pool[color] = (pool[color] || 0) + 1;
    return dlog({ ...state, [caster]: { ...state[caster], mana: pool } }, `${card.name}: ${caster} gets +${mana}.`, 'mana');
  },
  createToken: (state, { token }, { card, caster, amount }) => createToken(state, token, amount, caster, card.iid),
};

/** `aim` and `steps` are those of the spell, ability or trigger, not of the card. */
export function runScript(state, { steps, aim }, { card, caster, targets, xVal }) {
  const tgt = targets?.[0];
  if (aim && !fits(state, aim, tgt, card)) return fizzles(state, card);
  return (steps ?? []).reduce((s, step) => {
    if (!OPS[step.op]) return dlog(s, `${card.name}: unknown script op ${step.op}.`, 'script-error');
    return OPS[step.op](s, step, { card, caster, tgt, amount: step.amount === 'x' ? xVal ?? 0 : step.amount });
  }, state);
}
