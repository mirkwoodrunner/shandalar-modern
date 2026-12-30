// src/session/dungeon.js
// Walking through a dungeon: docs/SYSTEMS.md, Sections 9 and 34.8. The layout is
// the web game's. Everything about the dungeon the player is in is run.dungeon, as
// plain data, and it is gone once they are out.
//
// Shandalar stands still meanwhile. run.below counts the time spent in dungeons, so
// that the clock the host sees never goes back.

import { checkLOS, generateDungeon } from '../engine/DungeonGenerator.js';
import { ARCHETYPES } from '../data/cards.js';
import { CHAOTIC } from '../data/decksSpectralChaos.js';
import { ARRIVE, REACH, SLICE, createWalking, tileAt } from './walking.js';
import { createSeededRandom } from './seededRandom.js';

/** How slow the floor is, 1 being a plain. */
export const FLOOR = 1.4;
/** How far off a guard notices the player, in tiles, and how much faster than the player it then comes. */
export const NOTICE = 5;
export const CHASE = 1.2;
/** Fortune spots in each dungeon. */
export const SPOTS = 2;

/** reached: the player has come to a chest or a staircase. True if that needs them. */
export function createDungeon(campaign, { reached }) {
  const here = () => campaign.run.dungeon;
  const isFloor = cell => Boolean(cell) && cell.type !== 'WALL';
  // A guard on the move stands between tiles.
  const on = (thing, cell) => Math.round(thing.x) === cell.x && Math.round(thing.y) === cell.y;
  const near = (thing, x, y, reach) => (thing.x + 0.5 - x) ** 2 + (thing.y + 0.5 - y) ** 2 <= reach * reach;
  const walking = createWalking({
    open: isFloor,
    likely: cell => cell.revealed && isFloor(cell),
    cost: () => FLOOR,
  });
  const chasing = createWalking({ open: isFloor, likely: isFloor, cost: () => FLOOR / CHASE });

  /** Guards near enough to see the player come after them from now on. */
  function notice() {
    const { tiles, player, foes } = here();
    const { x, y } = tileAt(tiles, player.x, player.y);
    for (const foe of foes) {
      if (!foe.awake && near(foe, player.x, player.y, NOTICE) && checkLOS(tiles, Math.round(foe.x), Math.round(foe.y), x, y)) foe.awake = true;
    }
  }

  /** One slice of a guard's way to the player. */
  function chase(foe) {
    const { tiles, player } = here();
    const body = { x: foe.x + 0.5, y: foe.y + 0.5 };
    const way = { tiles, player: body, goal: { x: player.x, y: player.y }, route: [] };
    chasing.plan(way);
    chasing.walk(way, {});
    Object.assign(foe, { x: body.x - 0.5, y: body.y - 0.5, moving: body.moving });
  }

  /** Shows what can be seen from here. True if there was something new. */
  function look() {
    const { tiles, player } = here();
    const { x, y } = tileAt(tiles, player.x, player.y);
    const fresh = tiles.flat().filter(c => isFloor(c) && !c.revealed && checkLOS(tiles, x, y, c.x, c.y));
    for (const cell of fresh) cell.revealed = true;
    return fresh.length > 0;
  }

  /** The chest or staircase the player has just come to. It counts again only after leaving its tile. */
  function arriving() {
    const { player, tiles, things, goal, visited } = here();
    const thing = things.find(t => on(t, tileAt(tiles, player.x, player.y)));
    if (visited !== null && visited !== thing?.id) here().visited = null;
    if (!thing || thing.id === visited || thing.open) return null;
    // On the way to somewhere else, just walk past.
    if (goal && !on(thing, tileAt(tiles, goal.x, goal.y))) return null;
    if (!near(thing, player.x, player.y, ARRIVE)) return null;
    here().visited = thing.id;
    return thing;
  }

  /** The map as far as it is known: floor is a dot, the walls around it are #, and the rest is blank. */
  function rows() {
    const { tiles } = here();
    const seen = (x, y) => isFloor(tiles[y]?.[x]) && tiles[y][x].revealed;
    const beside = (x, y) => [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => seen(x + dx, y + dy)));
    return tiles.map((row, y) => row.map((cell, x) => (seen(x, y) ? '.' : !isFloor(cell) && beside(x, y) ? '#' : ' ')).join(''));
  }

  /** With the cards of Spectral Chaos, every third guard has a Chaotic deck, but no machine does (docs/SYSTEMS.md, Section 8.5). */
  const chaotic = (deck, i, seed) => (campaign.run.cards === 'SPECTRAL_CHAOS' && deck !== 'ARTIFACT_CONTROL' && (seed + i) % 3 === 0
    ? CHAOTIC[(Math.floor(seed / 3) + i) % CHAOTIC.length] : null);

  const figure = ({ id, x, y, name, color, moving }) => {
    const { player } = here();
    // Also one that stands still watches you.
    return { id, name, color, x: x + 0.5, y: y + 0.5, dx: player.x - x - 0.5, dy: player.y - y - 0.5, moving: Boolean(moving) };
  };

  /** Where the fortune spots lie: free floor in any room but the first, by the dungeon's own seed. */
  function spots(grid, entities, start, seed) {
    const random = createSeededRandom(seed ^ 0x2545f491);
    const taken = entities.map(e => `${e.x},${e.y}`);
    // The first room is all that can be seen from the entrance without a corner in the way.
    const free = grid.flat().filter(c => c.type === 'FLOOR' && !taken.includes(`${c.x},${c.y}`)
      && !(checkLOS(grid, start.x, start.y, c.x, c.y) && Math.abs(c.x - start.x) + Math.abs(c.y - start.y) <= 4));
    return Array.from({ length: Math.min(SPOTS, free.length) }, () => {
      const [{ x, y }] = free.splice(Math.floor(random() * free.length), 1);
      return { type: 'SPOT', x, y };
    });
  }

  return {
    /** Makes a dungeon for this tile and puts the player at its entrance. */
    enter(tile) {
      const seed = campaign.roll(2 ** 31);
      const { grid, entities, playerStart: start } = generateDungeon(tile.dungeonData, seed);
      // The first room has nobody to guard a chest, so there is none.
      const all = [{ type: 'ENTRANCE', ...start, roomIndex: 0 }, ...entities.filter(e => e.type !== 'TREASURE' || e.roomIndex > 0)]
        
        .concat(spots(grid, entities, start, seed))
        .map((entity, id) => ({ ...entity, id }));
      campaign.run.dungeon = {
        // Further out, what it holds is worth more.
        ring: campaign.world.ring(tile),
        id: seed, name: tile.dungeonData.name, rule: tile.dungeonData.mod?.id ?? null, tiles: grid,
        foes: all.filter(e => e.type === 'ENEMY').map(({ id, x, y, name, tier, archKey, roomIndex }, i) => {
          // The dungeon says which color stands where, and the mix says who of it. Machines have no color.
          const color = ARCHETYPES[archKey].color[0] ?? '';
          const drawn = color ? campaign.draw(color) : { name, tier, archKey };
          return {
            id, x, y, name: drawn.name, tier: drawn.tier, level: drawn.level, room: roomIndex, color,
            deck: chaotic(drawn.archKey, i, seed) ?? drawn.archKey,
            // Every third guard has a question first.
            riddle: (seed + i) % 3 === 1,
          };
        }),
        things: all.filter(e => e.type !== 'ENEMY').map(({ id, x, y, type, roomIndex, gold, cardRarity }) => ({
          id, x, y, kind: type === 'TREASURE' ? 'CHEST' : type, room: roomIndex, gold, rarity: cardRarity,
        })),
        player: { x: start.x + 0.5, y: start.y + 0.5, dir: [0, 1], moving: false }, goal: null, route: [], visited: 0,
      };
    },

    /** An enemy is out of the way. A chest the player already stands on can open now. */
    remove(id) {
      const place = here();
      place.foes = place.foes.filter(foe => foe.id !== id);
      if (place.things.find(t => t.id === place.visited)?.kind === 'CHEST') place.visited = null;
    },

    /** Goes on with a saved dungeon. */
    resume() { if (here()) walking.halt(here()); },

    /** Lets time pass, like overworld.js does. Returns the enemy the player has walked into, if any. */
    pass(slices, input) {
      const place = here();
      walking.aim(place, input);
      for (let i = 0; i < slices; i++) {
        campaign.run.below += SLICE;
        const before = tileAt(place.tiles, place.player.x, place.player.y);
        walking.walk(place, input);
        if (tileAt(place.tiles, place.player.x, place.player.y) !== before) {
          if (look() && place.goal) walking.plan(place);
          notice();
        }
        for (const guard of place.foes) if (guard.awake) chase(guard);
        const foe = place.foes.find(f => near(f, place.player.x, place.player.y, REACH));
        if (foe) { walking.halt(place); return foe; }
        const thing = arriving();
        if (thing && reached(thing)) { walking.halt(place); return null; }
      }
      return null;
    },

    /** What the host draws, in the place of the land. */
    view(met = null) {
      const { id, name, tiles, foes, things, player, goal } = here();
      const seen = list => list.filter(t => tiles[Math.round(t.y)][Math.round(t.x)].revealed);
      return {
        time: campaign.world.current().time,
        player: { x: player.x, y: player.y, dx: player.dir[0], dy: player.dir[1], moving: player.moving },
        enemies: seen(foes).map(figure), goal, opened: [], ground: name, place: null, met: met && figure(met),
        dungeon: {
          id, name, rows: rows(), foes: foes.length,
          things: seen(things).map(({ id: thing, x, y, kind, open }) => ({ id: thing, x, y, kind, open: Boolean(open) })),
        },
      };
    },
  };
}
