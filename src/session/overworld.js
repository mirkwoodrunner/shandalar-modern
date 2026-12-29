// src/session/overworld.js
// The overworld in real time: docs/SYSTEMS.md, Section 34. The web game walks
// tile by tile instead and never imports this.
//
// Positions are in tiles, so the middle of tile (3, 5) is (3.5, 5.5). Time moves
// in fixed slices with one seeded random stream, so the same seed and the same
// input always give the same journey, on any machine at any frame rate.

import { COLORS, MAGE_NAMES, generateMap, pickMonster, LARGE_LAND, MAP_W, MAP_H, SMALL_LAND, TERRAIN } from '../engine/MapGenerator.js';
import { ARCHETYPES } from '../data/cards.js';
import { createSeededRandom } from './seededRandom.js';
import { ARRIVE, REACH, SLICE, createWalking, step, tileAt as find } from './walking.js';

export { ARRIVE, BODY, PACE, REACH, SLICE } from './walking.js';
export const ENEMY_PACE = 0.6;
/** Seconds the enemies stand still when a journey starts or goes on. */
export const SAFE_START = 1.5;
export const SIGHT = 2;
/** Most enemies on the map at the start. The web game's 40 make a campaign take about 70 duels. */
export const MOST_ENEMIES = 18;
export const MOST_ENEMIES_LARGE = 27;

const STAY = 0.3;
const UNKNOWN_COST = 2;
const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const DATA = { TOWN: 'townData', DUNGEON: 'dungeonData', CASTLE: 'castleData', RUIN: 'ruinData' };

/**
 * What the campaign adds to walking. Each of the last three may return true to stop
 * the clock, because something needs the player.
 */
const PLAIN = {
  shopPool: () => [],
  cost: tile => tile.terrain.moveC,
  tick: () => false,
  entered: () => false,
  arrived: () => false,
};

export function createOverworld(campaign = {}) {
  const rules = { ...PLAIN, ...campaign };
  let world = null;

  const current = () => {
    if (!world) throw new Error('No journey has been started.');
    return world;
  };
  const tileAt = (x, y) => find(world.tiles, x, y);
  const isWater = tile => !tile || tile.terrain === TERRAIN.WATER;
  const enemyMayStand = tile => !isWater(tile) && !tile.structure;
  // Unknown tiles count as land, so the way is planned again whenever some come into view.
  const walking = createWalking({
    open: tile => !isWater(tile),
    likely: tile => !(tile.revealed && isWater(tile)),
    cost: rules.cost,
    guess: tile => (tile.revealed ? rules.cost(tile) : UNKNOWN_COST),
  });

  /** What the player may know about this place, or null if there is nothing to know. */
  function placeOn(tile) {
    if (!tile?.structure) return null;
    const data = tile[DATA[tile.structure]];
    if (tile.structure === 'DUNGEON' && !data.clued) return null;
    return {
      x: tile.x, y: tile.y, kind: tile.structure, name: data.name ?? `${data.mage}'s castle`, color: data.color,
      held: tile.manaLink ?? undefined, done: Boolean(data.defeated || data.looted) || undefined,
    };
  }

  // A save from before there was a larger land doesn't say how large it is.
  const width = () => world.width ?? MAP_W;
  const height = () => world.height ?? MAP_H;

  /** How far out on a large land this is: 0 near the start, 1 further, 2 at the edges. 0 on a small land. */
  function ring(tile) {
    if (width() === MAP_W) return 0;
    const out = Math.max(Math.abs(tile.x - width() / 2) / (width() / 2), Math.abs(tile.y - height() / 2) / (height() / 2));
    return out < 0.4 ? 0 : out < 0.65 ? 1 : 2;
  }

  function reveal(far = SIGHT) {
    const { x, y } = tileAt(world.player.x, world.player.y);
    const opened = [];
    for (let ty = y - far; ty <= y + far; ty++) {
      for (let tx = x - far; tx <= x + far; tx++) {
        const tile = world.tiles[ty]?.[tx];
        if (!tile || (tile.revealed && world.opened.has(tile))) continue;
        tile.revealed = true;
        world.opened.add(tile);
        opened.push(ty * width() + tx);
      }
    }
    return opened;
  }

  /**
   * The map maker leaves a mage without a castle now and then, and then nobody could ever defeat
   * all five. Puts it on the land farthest from the other castles.
   */
  function addMissingCastles() {
    const land = world.tiles.flat();
    const far = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    for (const color of COLORS) {
      const castles = land.filter(t => t.structure === 'CASTLE');
      if (castles.some(t => t.castleData.color === color)) continue;
      const places = land.filter(t => t.structure);
      const lonely = tile => Math.min(...castles.map(c => far(tile, c)));
      const tile = land.filter(t => enemyMayStand(t) && !t.revealed && places.every(p => far(t, p) > 2))
        .reduce((a, b) => (lonely(b) > lonely(a) ? b : a));
      Object.assign(tile, { structure: 'CASTLE', castleData: { color, mage: MAGE_NAMES[color], defeated: false } });
    }
  }

  /**
   * Joins the towns with roads, the next nearest one each time, by the quickest way over land.
   * A way that runs along a road already there costs less, so roads come together.
   */
  function layRoads() {
    const { tiles } = world;
    const towns = tiles.flat().filter(t => t.structure === 'TOWN');
    if (!towns.length) return;
    const joined = new Set([towns[0]]);
    const left = new Set(towns.slice(1));
    while (left.size) {
      const costs = new Map([...joined].map(t => [t, 0]));
      const from = new Map();
      const buckets = [[...joined]];
      let found = null;
      for (let c = 0; c < buckets.length && !found; c++) {
        for (const tile of buckets[c] ?? []) {
          if (costs.get(tile) !== c) continue;
          if (left.has(tile)) { found = tile; break; }
          for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
            const next = tiles[tile.y + dy]?.[tile.x + dx];
            if (!next || isWater(next)) continue;
            const total = c + (next.road ? 6 : next.terrain.moveC * 10);
            if (total >= (costs.get(next) ?? Infinity)) continue;
            costs.set(next, total);
            from.set(next, tile);
            (buckets[total] ??= []).push(next);
          }
        }
      }
      // What is left can't be reached over land.
      if (!found) return;
      left.delete(found);
      for (let tile = found; tile; tile = from.get(tile)) {
        tile.road = true;
        joined.add(tile);
      }
    }
  }

  function spawnEnemies() {
    const { tiles, random } = world;
    const free = tiles.flat().filter(enemyMayStand);
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [free[i], free[j]] = [free[j], free[i]];
    }
    for (const tile of free.slice(0, Math.min(width() > MAP_W ? MOST_ENEMIES_LARGE : MOST_ENEMIES, Math.floor(free.length * 0.06)))) {
      // The further out, the stronger, however large the land is.
      const far = (Math.abs(tile.x - width() / 2) + Math.abs(tile.y - height() / 2)) * (MAP_W / width());
      const tier = far < 10 ? 1 : far < 20 ? (random() > 0.5 ? 2 : 1) : (random() > 0.7 ? 3 : 2);
      addEnemy(tile, { tier, ...pickMonster(tier, random) });
    }
  }

  function addEnemy(tile, { tier, name, archKey, henchman = false }) {
    world.enemies.push({ id: world.nextId++, x: tile.x + 0.5, y: tile.y + 0.5, dir: [0, 1], moving: false, goal: null,
      wait: world.random() * ENEMY_PACE, tier, name, archKey, henchman, color: ARCHETYPES[archKey].color[0] });
  }

  // -- Moving --------------------------------------------------------------------

  function moveEnemy(enemy) {
    const { player, random } = world;
    const [here, there] = [tileAt(enemy.x, enemy.y), tileAt(player.x, player.y)];
    const speed = SLICE / ENEMY_PACE;
    enemy.moving = false;
    if (Math.abs(here.x - there.x) + Math.abs(here.y - there.y) <= SIGHT) {
      enemy.goal = null;
      enemy.wait = 0;
      enemy.moving = step(world.tiles, enemy, player.x - enemy.x, player.y - enemy.y, speed, enemyMayStand) > 1e-6;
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
    enemy.moving = step(world.tiles, enemy, goal.x - enemy.x, goal.y - enemy.y, speed, enemyMayStand) > 1e-6;
    if (!enemy.moving || Math.abs(goal.x - enemy.x) + Math.abs(goal.y - enemy.y) < 1e-6) enemy.goal = null;
  }

  /** The enemy that has reached the player. A town, castle or ruin is out of their reach. */
  function caughtBy() {
    const { player, enemies } = world;
    if (tileAt(player.x, player.y).structure) return null;
    return enemies.find(e => (e.x - player.x) ** 2 + (e.y - player.y) ** 2 <= REACH * REACH) ?? null;
  }

  /** The place the player has just reached. It counts again only after leaving its tile. */
  function arriving() {
    const { player } = world;
    const tile = tileAt(player.x, player.y);
    if (world.visited && world.visited !== tile) world.visited = null;
    if (world.visited || !placeOn(tile)) return null;
    // On the way to somewhere else, just walk through.
    if (world.goal && tileAt(world.goal.x, world.goal.y) !== tile) return null;
    if ((tile.x + 0.5 - player.x) ** 2 + (tile.y + 0.5 - player.y) ** 2 > ARRIVE * ARRIVE) return null;
    world.visited = tile;
    return tile;
  }

  // -- What the host draws -------------------------------------------------------

  function view(met = null) {
    const { player, enemies, time, goal } = world;
    const opened = world.unseen;
    world.unseen = [];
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
    /** The live world, for other src/session code only. */
    current,
    placeOn,
    addEnemy,
    enemyMayStand,
    view,
    /** The tile the player stands on, if there is a place on it. */
    placeHere() {
      const tile = tileAt(world.player.x, world.player.y);
      return placeOn(tile) && tile;
    },

    /** Clears the fog further out than walking does. */
    lookAround(far) { world.unseen.push(...reveal(far)); },

    /** Marks a tile as seen from afar. */
    chart(tile) {
      tile.revealed = true;
      world.opened.add(tile);
      world.unseen.push(tile.y * width() + tile.x);
    },

    /** Puts the player in the middle of a tile. */
    jump(tile) {
      Object.assign(world.player, { x: tile.x + 0.5, y: tile.y + 0.5, moving: false });
      Object.assign(world, { goal: null, route: [], visited: tile });
      world.unseen.push(...reveal());
    },

    /** Enemies stand still again for a moment. */
    rest() { world.safe = SAFE_START; },

    /** Starts a journey in the land grown from this seed. */
    ring,
    /** How many times as far the walks are as on the small land. */
    stretch: () => width() / MAP_W,

    /** large: more than twice the room, with twice the places. */
    start(seed, large = false) {
      if (!Number.isInteger(seed)) throw new Error('A journey needs an integer seed.');
      const { tiles, startX, startY } = generateMap(seed, rules.shopPool(), large ? LARGE_LAND : SMALL_LAND);
      world = {
        tiles, width: tiles[0].length, height: tiles.length, random: createSeededRandom(seed ^ 0x5bd1e995), time: 0, safe: SAFE_START, opened: new Set(), unseen: [],
        player: { x: startX + 0.5, y: startY + 0.5, dir: [0, 1], moving: false }, enemies: [], nextId: 0,
        goal: null, route: [], visited: null,
      };
      addMissingCastles();
      layRoads();
      spawnEnemies();
      world.enemies = world.enemies.filter(e => Math.abs(e.x - world.player.x) + Math.abs(e.y - world.player.y) > SIGHT);
      world.unseen.push(...reveal());
    },

    /** Goes on with a saved journey. The player stands still, and so do the enemies for a moment. */
    resume(saved) {
      world = saved;
      walking.halt(world);
      Object.assign(world, { safe: SAFE_START, unseen: [...world.opened].map(t => t.y * width() + t.x) });
    },

    /** Everything about the land that stays the same, and where its places are. */
    map: () => ({
      width: width(), height: height(), slice: SLICE,
      terrain: world.tiles.map(row => row.map(t => t.terrain.id)),
      places: world.tiles.flat().map(placeOn).filter(Boolean),
      roads: world.tiles.flat().filter(t => t.road).map(t => t.y * width() + t.x),
    }),

    /**
     * Lets time pass, a whole number of slices. Input: { dx, dy } to steer, with a length of
     * up to 1, or { x, y } to walk somewhere. Neither means carry on. Returns the enemy met, if
     * any. Stops early for that, and when the campaign needs the player.
     */
    pass(slices, input) {
      current();
      walking.aim(world, input);
      for (let i = 0; i < slices; i++) {
        world.time += SLICE;
        const before = tileAt(world.player.x, world.player.y);
        walking.walk(world, input);
        const tile = tileAt(world.player.x, world.player.y);
        const seen = reveal();
        world.unseen.push(...seen);
        if (seen.length && world.goal) walking.plan(world);
        if (tile !== before && rules.entered(tile, seen.length)) return null;
        const place = arriving();
        if (place && rules.arrived(place)) return null;
        if (rules.tick(SLICE)) return null;
        if (world.safe > 0) { world.safe -= SLICE; continue; }
        world.enemies.forEach(moveEnemy);
        const met = caughtBy();
        if (met) {
          world.enemies = world.enemies.filter(e => e !== met);
          walking.halt(world);
          world.safe = SAFE_START;
          return met;
        }
      }
      return null;
    },
  };
}
