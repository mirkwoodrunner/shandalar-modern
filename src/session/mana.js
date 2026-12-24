// src/session/mana.js
// Works out which of the player's mana sources to tap for a cost. DuelCore still
// takes the payment and refuses one that falls short.
//
// Unspent mana hurts under the classic rules, so a source that makes two mana
// is only tapped when both are needed, unless nothing else will do.

import { hasKw, isCre, isLand, parseMana, reflectedColor } from '../engine/DuelCore.js';
import { KEYWORDS } from '../data/keywords.js';

const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];
const sum = pool => Object.values(pool).reduce((a, b) => a + b, 0);

/** Has a cost that needs this card untapped, and may it pay it yet? */
export const canTap = (card, state) => !card.tapped
  && (!isCre(card) || !card.summoningSick || hasKw(card, KEYWORDS.HASTE.id, state));

export const isManaAbility = card => !isLand(card) && /^(add(Mana|BB)|sacrificeForMana|paidMana)/.test(card.activated?.effect ?? '');

/**
 * Mana the player has to ask for: it costs mana, life or a permanent, or the source stays
 * tapped next turn. Tapping one of these without being told to would be a nasty surprise.
 */
export const isCostlyMana = card => isManaAbility(card)
  && (card.activated.cost.includes('sac') || ['paidMana', 'addManaWithSelfDamage'].includes(card.activated.effect) || /doesn't untap/i.test(card.text ?? ''));

const BASIC_MANA = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
const TRON = ['tower', 'mine', 'plant'];

/** Can this land be tapped for mana? Maze of Ith and Safe Haven, for example, can't. */
const makesMana = land => Boolean(land.landTypeOverride || land.produces)
  || !(land.activated || land.activatedAbilities);

/** What one tap of this land makes, as DuelCore adds it up: once for each color it can give. */
function landYields(land, state) {
  const { bf } = state.p;
  const all = [...bf, ...state.o.bf];
  // Sylvara's Overgrowth doubles what lands give, for both players.
  const taps = (land.id === 'mishrass_workshop' ? 3 : state.castleMod?.name === 'Overgrowth' ? 2 : 1)
    + (all.some(c => c.id === 'mana_flare') ? 1 : 0);
  const extra = [];
  if (land.enchantments?.some(e => e.mod?.wildGrowth)) extra.push('G');
  if (land.subtype?.includes('Plains') && bf.some(c => c.id === 'sunglasses_of_urza')) extra.push('R');
  if (land.subtype?.includes('Mountain') && all.some(c => c.name === 'Gauntlet of Might')) extra.push('R');
  if (land.tronPiece && TRON.every(piece => bf.some(c => c.tronPiece === piece))) extra.push(...(land.tronPiece === 'tower' ? 'CC' : 'C'));
  const colors = state.p.deepWater ? ['U'] : land.landTypeOverride ? [BASIC_MANA[land.landTypeOverride]] : (land.produces ?? ['C']);
  return colors.map(color => [...Array(taps).fill(color), ...extra]);
}

/** What one tap of this card can make: a list of alternatives, each a list of colors. */
function yieldsOf(card, state) {
  if (isLand(card)) return landYields(card, state);
  if (card.activated.effect === 'addManaAny') return ['W', 'U', 'B', 'R', 'G'].map(color => [color]);
  if (card.activated.effect === 'addManaReflected') return [[reflectedColor(state, 'p')]];
  return [[...(card.activated.mana ?? 'C')]];
}

function sourcesOf(state, exceptIid) {
  return state.p.bf
    .filter(c => c.iid !== exceptIid && canTap(c, state) && ((isLand(c) && makesMana(c)) || (isManaAbility(c) && !isCostlyMana(c))))
    .map(c => ({ iid: c.iid, kind: isLand(c) ? 'land' : c.activated.effect, creature: isCre(c), useful: Boolean(c.activatedAbilities), yields: yieldsOf(c, state) }))
    // Creatures have other work to do, and flexible sources are worth keeping. So is a Desert or a Mishra's Factory.
    .sort((a, b) => a.creature - b.creature || a.yields.length - b.yields.length || a.useful - b.useful);
}

/** The mana part of an ability's cost, X included. The rest (tapping, sacrificing, counters) is DuelCore's to take. */
export const abilityMana = cost => /^counter/.test(cost)
  ? '' : cost.replace(/discardLastDrawn|discardRandom|sacArt|sacCre|payLife\d|exile|sac|T|,/g, '');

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
