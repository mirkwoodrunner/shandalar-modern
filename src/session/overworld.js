// src/session/overworld.js
// The overworld in real time: docs/SYSTEMS.md, Section 31. The web game walks
// tile by tile instead and never imports this.
//
// Positions are in tiles, so the middle of tile (3, 5) is (3.5, 5.5). Time moves
// in fixed slices with one seeded random stream, so the same seed and the same
// input always give the same journey, on any machine at any frame rate.

import { generateMap, pickMonster, MAP_W, MAP_H, TERRAIN } from '../engine/MapGenerator.js';
import { ARCHETYPES } from '../data/cards.js';
import { createSeededRandom } from './seededRandom.js';

export const SLICE = 1 / 30;
/** Seconds to cross a tile that costs 1. */
export const PACE = 0.25;
export const ENEMY_PACE = 0.6;
/** Seconds the enemies stand still when a journey starts or goes on. */
export const SAFE_START = 1.5;
export const SIGHT = 2;
export const REACH = 0.6;
/** Half a traveller's width. Water stops you at this distance. */
export const BODY = 0.3;

const STAY = 0.3;
const UNKNOWN_COST = 2;
const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const DATA = { TOWN: 'townData', DUNGEON: 'dungeonData', CASTLE: 'castleData', RUIN: 'ruinData' };

export function createOverworld() {
  let world = null;

  const current = () => {
    if (!world) throw new Error('No journey has been started.');
    return world;
  };
  const tileAt = (x, y) => world.tiles[Math.floor(y)]?.[Math.floor(x)];
  const isWater = tile => !tile || tile.terrain === TERRAIN.WATER;
  const enemyMayStand = tile => !isWater(tile) && !tile.structure;
  const costOf = tile => tile.terrain.moveC;

  const fits = (x, y, open) => [[-BODY, -BODY], [BODY, -BODY], [-BODY, BODY], [BODY, BODY]]
    .every(([dx, dy]) => open(tileAt(x + dx, y + dy)));

  /** Moves toward a point, sliding along whatever is in the way. Returns the distance covered. */
  function step(who, dx, dy, distance, open) {
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < 1e-9) return 0;
    const far = Math.min(distance, length);
    const { x, y } = who;
    if (fits(x + dx / length * far, y, open)) who.x += dx / length * far;
    if (fits(who.x, y + dy / length * far, open)) who.y += dy / length * far;
    who.dir = [dx / length, dy / length];
    return Math.abs(who.x - x) + Math.abs(who.y - y);
  }

  /** What the player may know about this place, or null if there is nothing to know. */
  function placeOn(tile) {
    if (!tile?.structure) return null;
    const data = tile[DATA[tile.structure]];
    if (tile.structure === 'DUNGEON' && !data.clued) return null;
    return { x: tile.x, y: tile.y, kind: tile.structure, name: data.name ?? `${data.mage}'s castle`, color: data.color };
  }

  function reveal() {
    const { x, y } = tileAt(world.player.x, world.player.y);
    const opened = [];
    for (let ty = y - SIGHT; ty <= y + SIGHT; ty++) {
      for (let tx = x - SIGHT; tx <= x + SIGHT; tx++) {
        const tile = world.tiles[ty]?.[tx];
        if (!tile || (tile.revealed && world.opened.has(tile))) continue;
        tile.revealed = true;
        world.opened.add(tile);
        opened.push(ty * MAP_W + tx);
      }
    }
    return opened;
  }

  function spawnEnemies() {
    const { tiles, random } = world;
    const free = tiles.flat().filter(enemyMayStand);
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [free[i], free[j]] = [free[j], free[i]];
    }
    return free.slice(0, Math.min(40, Math.floor(free.length * 0.06))).map((tile, id) => {
      const far = Math.abs(tile.x - MAP_W / 2) + Math.abs(tile.y - MAP_H / 2);
      const tier = far < 10 ? 1 : far < 20 ? (random() > 0.5 ? 2 : 1) : (random() > 0.7 ? 3 : 2);
      const { name, archKey } = pickMonster(tier, random);
      return { id, x: tile.x + 0.5, y: tile.y + 0.5, dir: [0, 1], moving: false, goal: null, wait: random() * ENEMY_PACE,
        tier, name, archKey, color: ARCHETYPES[archKey].color[0] };
    });
  }

  // -- Walking -------------------------------------------------------------------

  /** Seconds to walk straight there, or null if something unknown or wet is in the way. */
  function straightLine(from, to) {
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const parts = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 0.1);
    let cost = 0;
    for (let i = 1; i <= parts; i++) {
      const [x, y] = [from.x + dx * i / parts, from.y + dy * i / parts];
      const tile = tileAt(x, y);
      if (!tile?.revealed || !fits(x, y, t => !isWater(t))) return null;
      cost += costOf(tile) / parts;
    }
    return cost * Math.sqrt(dx * dx + dy * dy);
  }

  /**
   * The quickest way to the goal, or as near to it as known land goes. Unknown
   * tiles count as land, so the walk is planned again whenever some come into view.
   */
  function planWalk() {
    const { player, goal, tiles } = world;
    const start = tileAt(player.x, player.y);
    const open = t => t && !(t.revealed && isWater(t));
    const cost = new Map([[start, 0]]);
    const from = new Map();
    const buckets = [[start]];
    const gap = t => (t.x + 0.5 - goal.x) ** 2 + (t.y + 0.5 - goal.y) ** 2;
    let best = start;
    // Costs are whole tenths, so a list per cost keeps the tiles in order.
    for (let c = 0; c < buckets.length; c++) {
      for (const tile of buckets[c] ?? []) {
        if (cost.get(tile) !== c) continue;
        if (gap(tile) < gap(best)) best = tile;
        const go = (dx, dy, length) => {
          const next = tiles[tile.y + dy]?.[tile.x + dx];
          if (!open(next)) return;
          const total = c + Math.round(length * ((tile.revealed ? costOf(tile) : UNKNOWN_COST) + (next.revealed ? costOf(next) : UNKNOWN_COST)) / 2);
          if (total >= (cost.get(next) ?? Infinity)) return;
          cost.set(next, total);
          from.set(next, tile);
          (buckets[total] ??= []).push(next);
        };
        for (const [dx, dy] of SIDES) go(dx, dy, 10);
        for (const [dx, dy] of CORNERS) {
          if (open(tiles[tile.y]?.[tile.x + dx]) && open(tiles[tile.y + dy]?.[tile.x])) go(dx, dy, 14);
        }
      }
    }
    const route = [];
    for (let tile = best; tile !== start; tile = from.get(tile)) route.unshift({ x: tile.x + 0.5, y: tile.y + 0.5 });
    const end = best === tileAt(goal.x, goal.y) && fits(goal.x, goal.y, t => !isWater(t)) ? goal : null;
    if (end) route.splice(-1, 1, end);
    const direct = end && straightLine(player, end);
    world.route = direct != null && direct <= cost.get(best) / 10 + 0.5 ? [end] : route;
  }

  function movePlayer(input) {
    const { player } = world;
    const before = { x: player.x, y: player.y };
    const open = t => !isWater(t);
    let budget = SLICE / PACE / costOf(tileAt(player.x, player.y));
    if (input.dx || input.dy) {
      world.goal = null;
      world.route = [];
      const tilt = Math.min(1, Math.sqrt(input.dx * input.dx + input.dy * input.dy));
      step(player, input.dx * 1000, input.dy * 1000, budget * tilt, open);
    } else {
      while (world.route.length && budget > 1e-6) {
        const [next] = world.route;
        const covered = step(player, next.x - player.x, next.y - player.y, budget, open);
        const left = Math.abs(next.x - player.x) + Math.abs(next.y - player.y);
        if (left < 1e-6) world.route.shift();
        else if (covered < 1e-6) world.route = [];
        else break;
        budget -= covered;
      }
      if (!world.route.length) world.goal = null;
    }
    player.moving = Math.abs(player.x - before.x) + Math.abs(player.y - before.y) > 1e-6;
  }

  function moveEnemy(enemy) {
    const { player, random } = world;
    const [here, there] = [tileAt(enemy.x, enemy.y), tileAt(player.x, player.y)];
    const speed = SLICE / ENEMY_PACE;
    enemy.moving = false;
    if (Math.abs(here.x - there.x) + Math.abs(here.y - there.y) <= SIGHT) {
      enemy.goal = null;
      enemy.wait = 0;
      enemy.moving = step(enemy, player.x - enemy.x, player.y - enemy.y, speed, enemyMayStand) > 1e-6;
      return;
    }
    if (enemy.wait > 0) { enemy.wait -= SLICE; return; }
    if (!enemy.goal) {
      const [dx, dy] = SIDES[Math.floor(random() * 4)];
      const next = world.tiles[here.y + dy]?.[here.x + dx];
      if (random() < STAY || !enemyMayStand(next)) { enemy.wait = ENEMY_PACE; return; }
      enemy.goal = { x: next.x + 0.5, y: next.y + 0.5 };
    }
    const { goal } = enemy;
    enemy.moving = step(enemy, goal.x - enemy.x, goal.y - enemy.y, speed, enemyMayStand) > 1e-6;
    if (!enemy.moving || Math.abs(goal.x - enemy.x) + Math.abs(goal.y - enemy.y) < 1e-6) enemy.goal = null;
  }

  /** The enemy that has reached the player. A town, castle or ruin is out of their reach. */
  function caughtBy() {
    const { player, enemies } = world;
    if (tileAt(player.x, player.y).structure) return null;
    return enemies.find(e => (e.x - player.x) ** 2 + (e.y - player.y) ** 2 <= REACH * REACH) ?? null;
  }

  // -- What the host draws -------------------------------------------------------

  function view(opened, met = null) {
    const { player, enemies, time, goal } = world;
    const tile = tileAt(player.x, player.y);
    // Without the tier, which only the Orb of Knowing tells.
    const shown = ({ id, x, y, dir, moving, name, color }) => ({ id, x, y, dx: dir[0], dy: dir[1], moving, name, color });
    return {
      time,
      player: { x: player.x, y: player.y, dx: player.dir[0], dy: player.dir[1], moving: player.moving },
      enemies: enemies.filter(e => tileAt(e.x, e.y).revealed).map(shown),
      goal, opened, ground: tile.terrain.label, place: placeOn(tile), met: met && shown(met),
    };
  }

  return {
    /** The live world, for other src/session code only. Read it, never change it. */
    current,

    /** Starts a journey: { seed }. Returns the whole map and the first view. */
    start(setupJson) {
      const { seed } = JSON.parse(setupJson);
      if (!Number.isInteger(seed)) throw new Error('A journey needs an integer seed.');
      const { tiles, startX, startY } = generateMap(seed);
      world = {
        tiles, random: createSeededRandom(seed ^ 0x5bd1e995), time: 0, safe: SAFE_START, opened: new Set(),
        player: { x: startX + 0.5, y: startY + 0.5, dir: [0, 1], moving: false }, enemies: [], goal: null, route: [],
      };
      world.enemies = spawnEnemies().filter(e => Math.abs(e.x - world.player.x) + Math.abs(e.y - world.player.y) > SIGHT);
      return JSON.stringify({
        width: MAP_W, height: MAP_H, slice: SLICE,
        terrain: tiles.map(row => row.map(t => t.terrain.id)),
        places: tiles.flat().map(placeOn).filter(Boolean),
        view: view(reveal()),
      });
    },

    /**
     * Lets time pass, a whole number of slices. Input: { dx, dy } to steer, with a length of
     * up to 1, or { x, y } to walk somewhere. Neither means carry on. Stops early at a meeting.
     */
    pass(slices, inputJson) {
      current();
      const input = JSON.parse(inputJson);
      const opened = [];
      if (input.x != null && input.y != null) {
        world.goal = { x: Math.min(Math.max(input.x, 0), MAP_W - 0.01), y: Math.min(Math.max(input.y, 0), MAP_H - 0.01) };
        planWalk();
      }
      for (let i = 0; i < slices; i++) {
        world.time += SLICE;
        movePlayer(input);
        const seen = reveal();
        opened.push(...seen);
        if (seen.length && world.goal) planWalk();
        if (world.safe > 0) { world.safe -= SLICE; continue; }
        world.enemies.forEach(moveEnemy);
        const met = caughtBy();
        if (met) {
          world.enemies = world.enemies.filter(e => e !== met);
          Object.assign(world, { goal: null, route: [], safe: SAFE_START });
          world.player.moving = false;
          return JSON.stringify(view(opened, met));
        }
      }
      return JSON.stringify(view(opened));
    },
  };
}
