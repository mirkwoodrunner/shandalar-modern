// src/session/mana.js
// Works out which of the player's mana sources to tap for a cost. DuelCore still
// takes the payment and refuses one that falls short.
//
// Unspent mana hurts under the classic rules, so a source that makes two mana
// is only tapped when both are needed, unless nothing else will do.

import { manaFor, dolphinHelp, halfPairs, makesHalf, moonGift, explosionOf, hasKw, isColorBlind, isCre, isHushed, isLand, isLandOf, isMad, isTimeFor, landColors, makesNoMana, manaPerTap, parseMana, payersOf, reflectedColor } from '../engine/DuelCore.js';
import { KEYWORDS } from '../data/keywords.js';

const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];
const sum = pool => Object.values(pool).reduce((a, b) => a + b, 0);

/** Has a cost that needs this card untapped, and may it pay it yet? */
export const canTap = (card, state) => !card.tapped && !isMad(card)
  && (!isCre(card) || !card.summoningSick || hasKw(card, KEYWORDS.HASTE.id, state));

export const isManaAbility = card => !isLand(card) && !card.abilitiesLost && !isHushed(card) && /^(add(Mana|BB)|sacrificeForMana|paidMana)/.test(card.activated?.effect ?? '');

/**
 * Mana the player has to ask for: it costs mana, life or a permanent, or the source stays
 * tapped next turn. Tapping one of these without being told to would be a nasty surprise.
 */
export const isCostlyMana = card => isManaAbility(card)
  && (card.activated.cost.includes('sac') || ['paidMana', 'addManaWithSelfDamage'].includes(card.activated.effect) || /doesn't untap/i.test(card.text ?? ''));

const TRON = ['tower', 'mine', 'plant'];

/** Can this land be tapped for mana? Maze of Ith and Safe Haven, for example, can't. */
const makesMana = (land, state) => !makesNoMana(land) && !makesHalf(land) && manaPerTap(land, state) > 0
  && (Boolean(land.landTypeOverride || land.produces || land.manaCounter || land.enchantments?.some(e => e.mod?.makes || e.mod?.makesAny)) || !(land.activated || land.activatedAbilities));

/** Does this land make one mana of its own and one of any color? */
const fertile = (land, state) => manaPerTap(land, state) === 1 && Boolean(land.enchantments?.some(e => e.mod?.anyExtra));

/** What one tap of this land makes, as DuelCore adds it up: once for each color it can give. */
function landYields(land, state) {
  const { bf } = state.p;
  const all = [...bf, ...state.o.bf];
  const taps = manaPerTap(land, state) + all.filter(c => c.id === 'mana_flare').length;
  const extra = (land.enchantments ?? []).filter(e => e.mod?.wildGrowth).map(() => 'G')
    .concat((land.enchantments ?? []).filter(e => e.mod?.extraMana).flatMap(e => [...e.mod.extraMana]));
  if (isLandOf(land, 'Mountain')) extra.push(...all.filter(c => c.name === 'Gauntlet of Might').map(() => 'R'));
  if (land.tronPiece && TRON.every(piece => bf.some(c => c.tronPiece === piece))) extra.push(...(land.tronPiece === 'tower' ? 'CC' : 'C'));
  if (isLandOf(land, 'Forest')) extra.push(...all.filter(c => c.blooms && !c.abilitiesLost).map(() => 'G')); // Vernal Bloom
  extra.push(...explosionOf(land, state));
  const colors = landColors(land, state);
  // Dale and Moor: any two of their colors.
  if (land.mixes && manaPerTap(land, state) === 2) return colors.flatMap((a, i) => colors.slice(i).map(b => [a, b, ...Array(taps - 2).fill(a), ...extra]));
  // Fertile Ground: the second mana is of any color.
  if (fertile(land, state)) return colors.flatMap(color => ['W', 'U', 'B', 'R', 'G'].map(any => [color, any, ...extra]));
  return colors.map(color => [...Array(taps).fill(color), ...extra]);
}

/** What one tap of this card can make: a list of alternatives, each a list of colors. */
function yieldsOf(card, state) {
  if (isLand(card)) return landYields(card, state);
  if (card.activated.effect === 'addManaAny') return ['W', 'U', 'B', 'R', 'G'].map(color => [color]);
  if (card.activated.effect === 'addManaReflected') return [[reflectedColor(state, 'p')]];
  return [[...(card.manaPer ? manaFor(card, state) : card.activated.mana ?? 'C'), ...Array(dolphinHelp(card, state) + moonGift(card, card.activated, state)).fill('C')]];
}

export function sourcesOf(state, exceptIid) {
  // Two halves of a color make one mana, so what makes them is tapped in pairs.
  const pairs = halfPairs(state, 'p', c => [exceptIid].flat().includes(c.iid)).map(({ cards, color }) => ({
    iid: cards[0].iid, iids: cards.map(c => ({ iid: c.iid, land: isLand(c) })), kind: 'half', creature: false, useful: true, yields: color ? [[color]] : ['W', 'U', 'B', 'R', 'G'].map(x => [x]) }));
  const whole = state.p.bf
    .filter(c => !makesHalf(c) && ![exceptIid].flat().includes(c.iid) && canTap(c, state) && ((isLand(c) && makesMana(c, state)) || (isManaAbility(c) && !isCostlyMana(c) && isTimeFor(c.activated, state, 'p'))))
    .map(c => ({ iid: c.iid, mixes: isLand(c) && ((Boolean(c.mixes) && manaPerTap(c, state) === 2) || fertile(c, state)), kind: isLand(c) ? 'land' : c.activated.effect, creature: isCre(c), hurts: Boolean(c.tapDamage || c.restsAfterMana), free: c.landTypeOverride ? null : c.freeMana, useful: Boolean(c.activatedAbilities), yields: yieldsOf(c, state) }))
    .filter(source => source.yields.length && source.yields[0].length); // A Reflecting Pool on its own makes nothing.
  return [...whole, ...pairs]
    // Creatures have other work to do. A land that makes more than one mana, with Wild Growth say, is kept for when it
    // is needed, and so are flexible sources, a Desert or a Mishra's Factory.
    .sort((a, b) => a.creature - b.creature || size(a) - size(b) || a.yields.length - b.yields.length || a.useful - b.useful);
}

const size = source => source.yields[0].length;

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
  const blind = isColorBlind(state);
  const pays = pip => mana => payersOf(pip, blind).includes(mana);
  for (const color of COLORS) {
    for (let i = 0; i < need[color]; i++) {
      const paid = payersOf(color, blind).find(mana => pool[mana] > 0);
      if (paid) pool[paid] -= 1; else pips.push(color);
    }
  }

  // Give each colored symbol its own source, trying again if an early pick was wrong.
  const place = (index, free, chosen) => {
    if (index === pips.length) return { free, chosen };
    // What an earlier pick makes besides comes first.
    const pip = pips[index];
    const had = chosen.find(c => c.rest.some(pays(pip)));
    if (had) {
      const rest = had.rest.filter((_, i) => i !== had.rest.findIndex(pays(pip)));
      return place(index + 1, free, chosen.map(c => (c === had ? { ...had, rest } : c)));
    }
    const tried = new Set();
    for (const source of free) {
      const same = JSON.stringify([source.kind, source.yields]);
      if (tried.has(same)) continue;
      tried.add(same);
      for (const mana of source.yields.filter(y => y.some(pays(pip))).slice(0, source.mixes ? undefined : 1)) {
        const found = place(index + 1, free.filter(s => s !== source), [...chosen, { source, mana, rest: mana.filter((_, i) => i !== mana.findIndex(pays(pip))) }]);
        if (found) return found;
      }
    }
    return null;
  };
  const solve = sources => {
    const placed = place(0, sources, []);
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
    // A half that floats already gets its other half first. Otherwise it would join one of a pair.
    const single = free.find(s => s.kind === 'half' && s.iids.length === 1);
    if (single && chosen.some(c => c.source.kind === 'half')) chosen.push({ source: single, mana: single.yields[0] });
    return chosen;
  };
  // Small sources first can tap one too many: GG is one Forest with Wild Growth, not that one and another. So it is
  // worked out with the big ones first as well, and the plan that makes less mana is taken.
  const sources = sourcesOf(state, exceptIid);
  const made = plan => plan.reduce((n, c) => n + c.mana.length, 0);
  const bestOf = from => {
    const [small, big] = [from, [...from].sort((a, b) => a.creature - b.creature || size(b) - size(a))].map(solve);
    return big && small && made(big) < made(small) ? big : small;
  };
  // Ancient Tomb hurts, so it is only tapped if nothing else will do. Caldera Lake makes one kind of mana that doesn't.
  const painless = sources.filter(s => !s.hurts || s.free).map(s => (s.hurts ? { ...s, yields: s.yields.filter(y => y[0] === s.free) } : s)).filter(s => s.yields.length);
  const chosen = bestOf(painless) ?? bestOf(sources);
  if (!chosen) return null;
  chosen.sort((a, b) => (b.source.iids?.length === 1) - (a.source.iids?.length === 1));
  return chosen.map(({ source, mana }) => ({ iid: source.iid, ...(source.iids && { iids: source.iids }), kind: source.kind, mana: source.mixes ? mana.slice(0, 2).join('') : mana[0] }));
}

/** The actions that tap one planned source. */
export function tapActions({ iid, iids, kind, mana }) {
  if (kind === 'half') return iids.map(c => ({ type: c.land ? 'TAP_LAND' : 'TAP_ART_MANA', who: 'p', iid: c.iid, mana }));
  if (kind === 'land') return [{ type: 'TAP_LAND', who: 'p', iid, mana }];
  if (kind === 'addManaAny') return [{ type: 'ACTIVATE_ABILITY', who: 'p', iid }, { type: 'CHOOSE_BOP_COLOR', color: mana }];
  return [{ type: 'TAP_ART_MANA', who: 'p', iid }];
}
