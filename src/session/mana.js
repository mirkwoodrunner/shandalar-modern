// src/session/mana.js
// Works out which of the player's mana sources to tap for a cost. DuelCore still
// takes the payment and refuses one that falls short.
//
// Unspent mana hurts under the classic rules, so a source that makes two mana
// is only tapped when both are needed, unless nothing else will do.

import { hasKw, isCre, isLand, parseMana } from '../engine/DuelCore.js';
import { KEYWORDS } from '../data/keywords.js';

const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];
const sum = pool => Object.values(pool).reduce((a, b) => a + b, 0);

/** Has a cost that needs this card untapped, and may it pay it yet? */
export const canTap = (card, state) => !card.tapped
  && (!isCre(card) || !card.summoningSick || hasKw(card, KEYWORDS.HASTE.id, state));

const isManaAbility = card => !isLand(card) && Boolean(card.activated?.effect?.startsWith('addMana'));

/**
 * Mana the player has to ask for: the source is used up, or stays tapped next
 * turn. Tapping one of these without being told to would be a nasty surprise.
 */
export const isCostlyMana = card => isManaAbility(card)
  && (card.activated.cost.includes('sac') || /doesn't untap/i.test(card.text ?? ''));

/** What one tap of this card can make: a list of alternatives, each a list of colors. */
function yieldsOf(card, state) {
  // Sylvara's Overgrowth doubles what lands give, for both players.
  const taps = state.castleMod?.name === 'Overgrowth' ? 2 : 1;
  if (isLand(card)) return (card.produces ?? ['C']).map(color => Array(taps).fill(color));
  if (card.activated.effect === 'addManaAny') return ['W', 'U', 'B', 'R', 'G'].map(color => [color]);
  return [[...(card.activated.mana ?? 'C')]];
}

function sourcesOf(state, exceptIid) {
  return state.p.bf
    .filter(c => c.iid !== exceptIid && canTap(c, state) && (isLand(c) || (isManaAbility(c) && !isCostlyMana(c))))
    .map(c => ({ iid: c.iid, kind: isLand(c) ? 'land' : c.activated.effect, creature: isCre(c), yields: yieldsOf(c, state) }))
    // Creatures have other work to do, and flexible sources are worth keeping.
    .sort((a, b) => Number(a.creature) - Number(b.creature) || a.yields.length - b.yields.length);
}

/** The mana part of an ability's cost. The rest (tapping, sacrificing, counters) is DuelCore's to take. */
export const abilityMana = cost => /^counter/.test(cost)
  ? '' : cost.replace(/discardLastDrawn|discardRandom|sacArt|sacCre|payLife2|exile|sac|T|,/g, '');

/**
 * Sources to tap for this cost on top of the mana already in the pool, as
 * { iid, kind, mana }. An empty list if the pool is enough, null if nothing is.
 */
export function planPayment(state, cost, xVal = 0, exceptIid = null) {
  const need = parseMana(cost);
  const pool = { ...state.p.mana };
  const pips = [];
  for (const color of COLORS) {
    const paid = Math.min(pool[color] ?? 0, need[color]);
    pool[color] = (pool[color] ?? 0) - paid;
    for (let i = paid; i < need[color]; i++) pips.push(color);
  }

  // Give each colored symbol its own source, trying again if an early pick was wrong.
  const place = (index, free, chosen) => {
    if (index === pips.length) return { free, chosen };
    // What an earlier pick makes besides comes first.
    const pip = pips[index];
    const had = chosen.find(c => c.rest.includes(pip));
    if (had) {
      const rest = had.rest.filter((_, i) => i !== had.rest.indexOf(pip));
      return place(index + 1, free, chosen.map(c => (c === had ? { ...had, rest } : c)));
    }
    const tried = new Set();
    for (const source of free) {
      const mana = source.yields.find(y => y.includes(pip));
      const same = JSON.stringify([source.kind, source.yields]);
      if (!mana || tried.has(same)) continue;
      tried.add(same);
      const found = place(index + 1, free.filter(s => s !== source), [...chosen, { source, mana, rest: mana.filter((_, i) => i !== mana.indexOf(pip)) }]);
      if (found) return found;
    }
    return null;
  };
  const placed = place(0, sourcesOf(state, exceptIid), []);
  if (!placed) return null;

  const { free, chosen } = placed;
  let owed = need.generic + xVal - sum(pool) - chosen.reduce((n, c) => n + c.rest.length, 0);
  while (owed > 0) {
    // Exact first, so nothing is left over to burn. Then whatever wastes least.
    const fits = free.filter(s => s.yields[0].length <= owed);
    const best = fits.length
      ? fits.reduce((a, b) => (b.yields[0].length > a.yields[0].length ? b : a))
      : free.reduce((a, b) => (a && a.yields[0].length <= b.yields[0].length ? a : b), null);
    if (!best) return null;
    free.splice(free.indexOf(best), 1);
    chosen.push({ source: best, mana: best.yields[0] });
    owed -= best.yields[0].length;
  }
  return chosen.map(({ source, mana }) => ({ iid: source.iid, kind: source.kind, mana: mana[0] }));
}

/** The actions that tap one planned source. */
export function tapActions({ iid, kind, mana }) {
  if (kind === 'land') return [{ type: 'TAP_LAND', who: 'p', iid, mana }];
  if (kind === 'addManaAny') return [{ type: 'ACTIVATE_ABILITY', who: 'p', iid }, { type: 'CHOOSE_BOP_COLOR', color: mana }];
  return [{ type: 'TAP_ART_MANA', who: 'p', iid }];
}
