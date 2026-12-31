// src/session/ascentMap.js
// The land of one act of the Ascent: an island with paths that fork and meet again
// on the way from the shore to a mage's castle. docs/SYSTEMS.md, Section 35.2.

import {
  CASTLE_NAMES, HENCHMAN_TABLE, MAGE_BOSS_ARCHS, MAGE_NAMES, MONSTER_TABLE, pickMonster,
} from '../engine/MapGenerator.js';
import { NUMBERS } from './ascentLevels.js';

/** Stops between the shore and the castle, how many can lie beside each other, and how many ways lead through. */
export const STEPS = 8;
const LANES = 4;
const WALKS = 4;
export const WIDTH = STEPS * 2 + 7;
export const HEIGHT = 11;

/** What can be at a stop, how often, and from which step on, and up to which. The first is always a fight and the last a camp. */
const stopsWith = lairs => [['fight', 44, 0], ['event', 22, 0], ['shop', 14, 0], ['lair', lairs, 2], ['treasure', 7, 1], ['camp', 8, 3, STEPS - 3]];

/** A mage's land, and what else grows there. */
export const LANDS = { W: 'PLAINS', U: 'ISLAND', B: 'SWAMP', R: 'MOUNTAIN', G: 'FOREST' };
const PATCHES = { W: 'FOREST', U: 'WATER', B: 'FOREST', R: 'PLAINS', G: 'PLAINS' };

/** How strong enemies are, from 1 to 3. They get stronger with every act, and halfway through every second one. */
export const tierAt = (act, step) => Math.min(3, 1 + Math.floor((act + (step >= STEPS / 2 ? 1 : 0)) / 2));

/**
 * act: its number from 0. color: whose land it is. random: a stream of numbers from 0 to 1.
 * lairs, early: how common lairs are, and how many acts earlier enemies get stronger (ascentLevels.js).
 * Returns { color, terrain, stops }. Each stop is { id, step, x, y, kind, next, foe? }, and next holds the ids of
 * the stops its paths lead to. The first stop is the shore and the last the castle.
 */
export function createAct(act, color, random, { lairs = NUMBERS.lairs, early = NUMBERS.early } = {}) {
  const roll = n => Math.floor(random() * n);
  const pick = list => list[roll(list.length)];

  // -- The paths ----------------------------------------------------------------

  const ways = Array.from({ length: STEPS - 1 }, () => new Set());
  const used = Array.from({ length: STEPS }, () => new Set());
  let first = null;
  for (let walk = 0; walk < WALKS; walk++) {
    let lane = roll(LANES);
    // There is always a choice at the start.
    if (walk === 1 && lane === first) lane = (lane + 1 + roll(LANES - 1)) % LANES;
    first ??= lane;
    used[0].add(lane);
    for (let step = 0; step < STEPS - 1; step++) {
      let next = Math.min(LANES - 1, Math.max(0, lane + roll(3) - 1));
      // Paths meet, but never cross.
      if (ways[step].has(`${next}>${lane}`)) next = lane;
      ways[step].add(`${lane}>${next}`);
      used[step + 1].add(next);
      lane = next;
    }
  }

  const middle = (HEIGHT - 1) / 2;
  const stops = [{ id: 0, step: -1, x: 1, y: middle, kind: 'shore', next: [] }];
  const at = used.map((lanes, step) => new Map([...lanes].sort().map(lane => {
    const stop = { id: stops.length, step, x: 3 + step * 2, y: 2 + lane * 2 + (step % 2), kind: null, next: [] };
    stops.push(stop);
    return [lane, stop];
  })));
  const castle = { id: stops.length, step: STEPS, x: WIDTH - 3, y: middle, kind: 'castle', next: [] };
  stops.push(castle);
  stops[0].next = [...at[0].values()].map(s => s.id);
  ways.forEach((set, step) => [...set].sort().forEach(way => {
    const [from, to] = way.split('>').map(Number);
    at[step].get(from).next.push(at[step + 1].get(to).id);
  }));
  for (const camp of at[STEPS - 1].values()) camp.next = [castle.id];

  // -- What is there -------------------------------------------------------------

  const native = MONSTER_TABLE[LANDS[color]];
  const chooseKind = stop => {
    if (stop.step === 0) return 'fight';
    if (stop.step === STEPS - 1) return 'camp';
    // Two of the same in a row are only good if they are fights.
    const before = stops.filter(s => s.next.includes(stop.id)).map(s => s.kind);
    const open = stopsWith(lairs).filter(([kind, , from, to = STEPS]) => stop.step >= from && stop.step <= to && (kind === 'fight' || !before.includes(kind)));
    let left = random() * open.reduce((sum, [, weight]) => sum + weight, 0);
    return (open.find(([, weight]) => (left -= weight) < 0) ?? open[0])[0];
  };
  for (const stop of stops) stop.kind ??= chooseKind(stop);
  // Every land has a chest, a lair and a camp on the way, so there is always something to choose the way for.
  const special = ['treasure', 'lair', 'camp'];
  for (const [kind, , from, to = STEPS - 2] of stopsWith(lairs).filter(([k]) => special.includes(k))) {
    if (stops.some(s => s.kind === kind && s.step < STEPS - 1)) continue;
    const free = stops.filter(s => s.step >= from && s.step <= to && !special.includes(s.kind));
    if (free.length) pick(free).kind = kind;
  }
  for (const stop of stops) {
    const tier = tierAt(act + early, stop.step);
    if (stop.kind === 'fight') {
      const { name, archKey } = random() < 0.6 ? native[Math.min(tier, native.length) - 1] : pickMonster(tier, random);
      stop.foe = { name, deck: archKey, tier };
    } else if (stop.kind === 'lair') {
      const { name, archKey } = HENCHMAN_TABLE.find(h => h.color === color);
      stop.foe = { name, deck: archKey, tier };
    } else if (stop.kind === 'castle') stop.foe = { name: MAGE_NAMES[color], deck: MAGE_BOSS_ARCHS[color], tier: 3 };
  }

  // -- The island ----------------------------------------------------------------

  /** How far a tile is from the path between two stops. */
  const beside = (x, y, a, b) => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const along = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(a.x + along * dx - x, a.y + along * dy - y);
  };
  const near = (x, y) => Math.min(...stops.flatMap(s => s.next.map(id => beside(x, y, s, stops[id]))));
  const terrain = Array.from({ length: HEIGHT }, (_, y) => Array.from({ length: WIDTH }, (__, x) => {
    const [dx, dy] = [(x - (WIDTH - 1) / 2) / (WIDTH / 2), (y - middle) / (HEIGHT / 2)];
    const far = dx ** 4 + dy ** 4 + random() * 0.35;
    if (near(x, y) > 1.1 && far > 0.86) return 'WATER';
    return near(x, y) > 1.1 && random() < 0.3 ? PATCHES[color] : LANDS[color];
  }));

  return { color, name: CASTLE_NAMES[color], terrain, stops: stops.map(({ step, ...stop }) => ({ ...stop, step })) };
}
