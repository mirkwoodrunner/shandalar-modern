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

/** How slow the floor is, 1 being a plain. */
export const FLOOR = 1.4;

/** reached: the player has come to a chest or a staircase. True if that needs them. */
export function createDungeon(campaign, { reached }) {
  const here = () => campaign.run.dungeon;
  const isFloor = cell => Boolean(cell) && cell.type !== 'WALL';
  const on = (thing, cell) => thing.x === cell.x && thing.y === cell.y;
  const near = (thing, x, y, reach) => (thing.x + 0.5 - x) ** 2 + (thing.y + 0.5 - y) ** 2 <= reach * reach;
  /** Somebody to walk around, unless they are where the player wants to go. */
  const inTheWay = foe => !on(foe, tileAt(here().tiles, here().goal.x, here().goal.y));

  const walking = createWalking({
    open: isFloor,
    likely: cell => cell.revealed && isFloor(cell) && !here().foes.some(foe => on(foe, cell) && inTheWay(foe)),
    cost: () => FLOOR,
    clear: (x, y) => !here().foes.some(foe => near(foe, x, y, REACH + 0.1) && inTheWay(foe)),
  });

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

  const figure = ({ id, x, y, name, color }) => {
    const { player } = here();
    // They stay where they are, but they watch you.
    return { id, name, color, x: x + 0.5, y: y + 0.5, dx: player.x - x - 0.5, dy: player.y - y - 0.5, moving: false };
  };

  return {
    /** Makes a dungeon for this tile and puts the player at its entrance. */
    enter(tile) {
      const seed = campaign.roll(2 ** 31);
      const { grid, entities, playerStart: start } = generateDungeon(tile.dungeonData, seed);
      // The first room has nobody to guard a chest, so there is none.
      const all = [{ type: 'ENTRANCE', ...start, roomIndex: 0 }, ...entities.filter(e => e.type !== 'TREASURE' || e.roomIndex > 0)]
        .map((entity, id) => ({ ...entity, id }));
      campaign.run.dungeon = {
        id: seed, name: tile.dungeonData.name, rule: tile.dungeonData.mod?.id ?? null, tiles: grid,
        foes: all.filter(e => e.type === 'ENEMY').map(({ id, x, y, name, tier, archKey, roomIndex }, i) => ({
          id, x, y, name, tier, deck: chaotic(archKey, i, seed) ?? archKey, room: roomIndex, color: ARCHETYPES[archKey].color[0] ?? '',
        })),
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
        if (tileAt(place.tiles, place.player.x, place.player.y) !== before && look() && place.goal) walking.plan(place);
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
      const seen = list => list.filter(t => tiles[t.y][t.x].revealed);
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
