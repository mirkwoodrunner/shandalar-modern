// src/engine/core/scripts.js
// Runs a card script: the steps that a spell, ability or trigger has in its card's data (docs/SYSTEMS.md S36).
// Part of DuelCore: see docs/DUELCORE_SPLIT_PLAN.md. Code outside src/engine imports from DuelCore.js.

import { everyone, hasColor, hasKw, isArt, isCre, isEnch, isLand, isLegendary } from './cardTypes.js';
import { altered, buffed, burn, createToken, destroyIfAble, fizzles, foeOf, gainsLife, pickRandom } from '../DuelCore.js';
import { addCounters, checkControlGrants, checkDeath, discardCard, dlog, drawD, getBF, hurtCreatures, isProtectedFromSource, tapPermanent } from './state.js';

const isPlayer = id => id === 'p' || id === 'o';
const KINDS = {
  creature: isCre, land: isLand, artifact: isArt, enchantment: isEnch,
  flyer: (c, state) => isCre(c) && hasKw(c, 'FLYING', state),
  legend: c => isCre(c) && isLegendary(c),
};
/** All permanents that a step means with `{ each, keyword?, color? }`. */
const groupOf = (state, { each, keyword, color }) => everyone(state).filter(c => KINDS[each](c, state) && (!keyword || hasKw(c, keyword, state)) && (!color || hasColor(c, color)));

/** Is this still something the aim allows? */
function fits(state, aim, id, card) {
  if (isPlayer(id)) return aim === 'any' || aim === 'player';
  const target = id && getBF(state, id);
  if (!target || aim === 'player' || isProtectedFromSource(target, card, state)) return false;
  return (aim === 'any' ? isCre : KINDS[aim])(target, state);
}

const untap = (state, c) => checkControlGrants(altered(state, c.iid, () => ({ tapped: false })));

const OPS = {
  damage(state, { to }, { card, caster, tgt, amount }) {
    if (to?.each) return hurtCreatures(state, groupOf(state, to), amount, card);
    return burn(state, card, { target: tgt, caster, opponent: foeOf(caster) }[to], amount);
  },
  draw: (state, { who = 'caster' }, { caster, tgt, amount }) => drawD(state, { caster, opponent: foeOf(caster), target: tgt }[who], amount),
  gainLife: (state, { who = 'caster' }, { card, caster, tgt, amount }) => gainsLife(state, { caster, opponent: foeOf(caster), target: tgt }[who], amount, card),
  destroy(state, { to }, { card, tgt }) {
    if (to?.each) return groupOf(state, to).reduce((s, c) => destroyIfAble(s, c, card), state);
    return getBF(state, tgt) ? destroyIfAble(state, getBF(state, tgt), card) : state;
  },
  /** The player picks the cards, through the prompt of the hand limit. The AI discards at random, as for Disrupting Scepter. */
  discard(state, { who = 'opponent' }, { card, caster, tgt, amount }) {
    const victim = { caster, opponent: foeOf(caster), target: tgt }[who];
    const { hand } = state[victim];
    if (victim === 'p' && hand.length > amount) return { ...state, pendingCleanupDiscard: { controller: 'p', count: amount, sourceName: card.name } };
    let ns = state;
    for (let left = Math.min(amount, hand.length); left > 0; left--) {
      const lost = pickRandom(ns[victim].hand);
      ns = dlog(discardCard(ns, victim, lost.iid, { cause: 'effect', sourceName: card.name }), `${victim} discards ${lost.name}.`, 'effect');
    }
    return ns;
  },
  extraTurn(state, { who = 'caster' }, { card, caster, tgt }) {
    const w = { caster, opponent: foeOf(caster), target: tgt }[who];
    return dlog({ ...state, [w]: { ...state[w], extraTurns: (state[w].extraTurns || 0) + 1 } }, `${card.name}: ${w} takes an extra turn after this one.`, 'effect');
  },
  prevent(state, _, { card, tgt, amount }) {
    const shielded = x => ({ damageShield: (x.damageShield || 0) + amount });
    const ns = isPlayer(tgt) ? { ...state, [tgt]: { ...state[tgt], ...shielded(state[tgt]) } } : altered(state, tgt, shielded);
    return dlog(ns, `${card.name}: the next ${amount} damage to ${getBF(state, tgt)?.name ?? tgt} this turn is prevented.`, 'effect');
  },
  tap: (state, _, { tgt }) => (getBF(state, tgt) ? tapPermanent(state, getBF(state, tgt).controller, tgt) : state),
  tapOrUntap(state, _, { tgt }) {
    const c = getBF(state, tgt);
    return !c ? state : c.tapped ? untap(state, c) : tapPermanent(state, c.controller, tgt);
  },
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
