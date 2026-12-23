// src/session/walking.js
// How the player gets about, on the land and in dungeons: docs/SYSTEMS.md,
// Section 34.2. Steering by key or stick, or walking to a spot by the quickest way.
//
// A place to walk in is { tiles, player, goal, route }. tiles is rows of tiles with
// x, y and revealed. Positions are in tiles, so the middle of tile (3, 5) is (3.5, 5.5).

export const SLICE = 1 / 30;
/** Seconds to cross a tile that costs 1. */
export const PACE = 0.25;
/** Somebody this near has met you. */
export const REACH = 0.6;
/** How near the middle of a place you have to come to arrive there. */
export const ARRIVE = 0.45;
/** Half a traveller's width. Water and walls stop you at this distance. */
export const BODY = 0.3;

const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

export const tileAt = (tiles, x, y) => tiles[Math.floor(y)]?.[Math.floor(x)];

const fits = (tiles, x, y, open) => [[-BODY, -BODY], [BODY, -BODY], [-BODY, BODY], [BODY, BODY]]
  .every(([dx, dy]) => open(tileAt(tiles, x + dx, y + dy)));

/** Moves toward a point, sliding along whatever is in the way. Returns the distance covered. */
export function step(tiles, who, dx, dy, distance, open) {
  const length = Math.sqrt(dx * dx + dy * dy);
  if (length < 1e-9) return 0;
  const far = Math.min(distance, length);
  const { x, y } = who;
  if (fits(tiles, x + dx / length * far, y, open)) who.x += dx / length * far;
  if (fits(tiles, who.x, y + dy / length * far, open)) who.y += dy / length * far;
  who.dir = [dx / length, dy / length];
  return Math.abs(who.x - x) + Math.abs(who.y - y);
}

/**
 * open(tile): can be stood on. The tile may be undefined, beyond the edge.
 * likely(tile): worth planning a way across, as far as the player knows.
 * cost(tile): how slow it is, 1 being fastest. guess(tile): the same, as far as the player knows.
 * clear(x, y): nothing the player would rather walk around is this near.
 */
export function createWalking({ open, likely, cost, guess = cost, clear = () => true }) {
  /** Seconds to walk straight there, or null if something unknown or closed is in the way. */
  function straightLine({ tiles }, from, to) {
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const parts = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 0.1);
    let total = 0;
    for (let i = 1; i <= parts; i++) {
      const [x, y] = [from.x + dx * i / parts, from.y + dy * i / parts];
      const tile = tileAt(tiles, x, y);
      if (!tile?.revealed || !fits(tiles, x, y, open) || !clear(x, y)) return null;
      total += cost(tile) / parts;
    }
    return total * Math.sqrt(dx * dx + dy * dy);
  }

  /** Finds the quickest way to the goal, or as near to it as one can get. */
  function plan(place) {
    const { tiles, player, goal } = place;
    const start = tileAt(tiles, player.x, player.y);
    const costs = new Map([[start, 0]]);
    const from = new Map();
    const buckets = [[start]];
    const gap = t => (t.x + 0.5 - goal.x) ** 2 + (t.y + 0.5 - goal.y) ** 2;
    let best = start;
    // Costs are whole tenths, so a list per cost keeps the tiles in order.
    for (let c = 0; c < buckets.length; c++) {
      for (const tile of buckets[c] ?? []) {
        if (costs.get(tile) !== c) continue;
        if (gap(tile) < gap(best)) best = tile;
        const go = (dx, dy, length) => {
          const next = tiles[tile.y + dy]?.[tile.x + dx];
          if (!next || !likely(next)) return;
          const total = c + Math.round(length * (guess(tile) + guess(next)) / 2);
          if (total >= (costs.get(next) ?? Infinity)) return;
          costs.set(next, total);
          from.set(next, tile);
          (buckets[total] ??= []).push(next);
        };
        for (const [dx, dy] of SIDES) go(dx, dy, 10);
        for (const [dx, dy] of CORNERS) {
          const [side, front] = [tiles[tile.y]?.[tile.x + dx], tiles[tile.y + dy]?.[tile.x]];
          if (side && front && likely(side) && likely(front)) go(dx, dy, 14);
        }
      }
    }
    const route = [];
    for (let tile = best; tile !== start; tile = from.get(tile)) route.unshift({ x: tile.x + 0.5, y: tile.y + 0.5 });
    const end = best === tileAt(tiles, goal.x, goal.y) && fits(tiles, goal.x, goal.y, open) ? goal : null;
    if (end) route.splice(-1, 1, end);
    const direct = end && straightLine(place, player, end);
    place.route = direct != null && direct <= costs.get(best) / 10 + 0.5 ? [end] : route;
  }

  return {
    plan,

    /** Takes in where the player wants to walk, if the input says so. */
    aim(place, { x, y }) {
      if (x == null || y == null) return;
      const { tiles } = place;
      place.goal = { x: Math.min(Math.max(x, 0), tiles[0].length - 0.01), y: Math.min(Math.max(y, 0), tiles.length - 0.01) };
      plan(place);
    },

    /** One slice of walking. Input: { dx, dy } to steer, with a length of up to 1, or nothing to carry on. */
    walk(place, { dx, dy }) {
      const { tiles, player } = place;
      const before = { x: player.x, y: player.y };
      let budget = SLICE / PACE / cost(tileAt(tiles, player.x, player.y));
      if (dx || dy) {
        place.goal = null;
        place.route = [];
        step(tiles, player, dx * 1000, dy * 1000, budget * Math.min(1, Math.sqrt(dx * dx + dy * dy)), open);
      } else {
        while (place.route.length && budget > 1e-6) {
          const [next] = place.route;
          const covered = step(tiles, player, next.x - player.x, next.y - player.y, budget, open);
          const left = Math.abs(next.x - player.x) + Math.abs(next.y - player.y);
          if (left < 1e-6) place.route.shift();
          else if (covered < 1e-6) place.route = [];
          else break;
          budget -= covered;
        }
        if (!place.route.length) place.goal = null;
      }
      player.moving = Math.abs(player.x - before.x) + Math.abs(player.y - before.y) > 1e-6;
    },

    /** Stops where they are. */
    halt(place) {
      Object.assign(place, { goal: null, route: [] });
      place.player.moving = false;
    },
  };
}
