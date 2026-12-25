/**
 * @module-tag engine
 * @module-tag overworld
 */
// The real-time overworld against docs/SYSTEMS.md, Section 34.

import { beforeEach, describe, expect, it } from 'vitest';
import { TERRAIN } from '../../engine/MapGenerator.js';
import { createOverworld, BODY, ENEMY_PACE, MOST_ENEMIES, PACE, SAFE_START, SLICE } from '../overworld.js';

let world;
let now;
const start = seed => { world.start(seed); return { ...world.map(), view: world.view() }; };
const pass = (seconds, input = {}) => {
  const met = world.pass(Math.round(seconds / SLICE), input);
  return world.view(met);
};
/** An empty map of one terrain, with water around it, known everywhere. */
function plain(terrain = TERRAIN.PLAINS) {
  now.tiles.flat().forEach(t => {
    const edge = !t.x || !t.y || t.x === 63 || t.y === 39;
    Object.assign(t, { terrain: edge ? TERRAIN.WATER : terrain, structure: null, revealed: true });
    now.opened.add(t);
  });
  now.enemies = [];
  Object.assign(now.player, { x: 20.5, y: 20.5 });
}
const enemy = (x, y, over = {}) => {
  const e = { id: 99, x, y, dir: [0, 1], goal: null, wait: 0, tier: 1, name: 'Goblin Raider', archKey: 'RED_AGGRO', color: 'R', ...over };
  now.enemies.push(e);
  return e;
};

beforeEach(() => {
  world = createOverworld();
  start(7);
  now = world.current();
});

describe('@engine @overworld Real-time overworld', () => {
  it('starts on land with the 25 tiles around the player known', () => {
    const { terrain, places, view, width, height } = start(7);
    expect([terrain.length, terrain[0].length]).toEqual([height, width]);
    expect(terrain[Math.floor(view.player.y)][Math.floor(view.player.x)]).not.toBe('WATER');
    expect(view.opened).toHaveLength(25);
    expect(places.map(p => p.kind)).toContain('TOWN');
    expect(places.some(p => p.kind === 'DUNGEON')).toBe(false);
  });

  it('has all five castles, also where the map maker left one out', () => {
    for (let seed = 1; seed <= 60; seed++) {
      start(seed);
      const castles = world.current().tiles.flat().filter(t => t.structure === 'CASTLE');
      expect(castles.map(t => t.castleData.color).sort().join('')).toBe('BGRUW');
      expect(castles.filter(t => t.terrain === TERRAIN.WATER)).toEqual([]);
    }
  });

  it('starts with no more enemies than the limit, on every land', () => {
    for (let seed = 1; seed <= 20; seed++) {
      start(seed);
      const { length } = world.current().enemies;
      expect(length, `land ${seed}`).toBeLessThanOrEqual(MOST_ENEMIES);
      expect(length, `land ${seed}`).toBeGreaterThan(MOST_ENEMIES / 2);
    }
  });

  it('gives the same journey for the same seed and input, whatever the frame rate', () => {
    const journey = slices => {
      start(11);
      // A meeting ends a pass early, so count the slices that really went by.
      for (let done = 0; done < 600; done = Math.round(world.current().time / SLICE)) {
        const [until, input] = done < 300 ? [300, { dx: 0.6, dy: -0.8 }] : [600, { dx: -1, dy: 0 }];
        world.pass(Math.min(slices, until - done), input);
      }
      const { player, enemies, time } = world.current();
      return JSON.stringify([player, enemies, time]);
    };
    expect(journey(1)).toBe(journey(1));
    const [slow, fast] = [journey(4), journey(1)];
    expect(slow).toBe(fast);
  });

  it.each([['PLAINS', 1], ['FOREST', 2], ['MOUNTAIN', 2], ['ISLAND', 2], ['SWAMP', 3]])('crosses %s at cost %i', (id, cost) => {
    plain(TERRAIN[id]);
    const { player } = pass(1, { dx: 1, dy: 0 });
    expect(player.x - 20.5).toBeCloseTo(1 / PACE / cost, 5);
    expect(player.moving).toBe(true);
  });

  it('is no faster diagonally, and slower with a half-tilted stick', () => {
    plain();
    const diagonal = pass(1, { dx: 1, dy: 1 }).player;
    expect(Math.hypot(diagonal.x - 20.5, diagonal.y - 20.5)).toBeCloseTo(1 / PACE, 5);
    plain();
    expect(pass(1, { dx: 0.5, dy: 0 }).player.x - 20.5).toBeCloseTo(0.5 / PACE, 5);
  });

  it('stops at water and slides along it', () => {
    plain();
    now.player.y = 1.5;
    const { player } = pass(1, { dx: 1, dy: -1 });
    expect(player.y).toBeGreaterThanOrEqual(1 + BODY - 1e-9);
    expect(player.x).toBeGreaterThan(22);
  });

  it('walks to a chosen spot and stops there', () => {
    plain();
    const { player, goal } = pass(4, { x: 26.2, y: 23.7 });
    expect(player).toMatchObject({ moving: false });
    expect([player.x, player.y]).toEqual([expect.closeTo(26.2, 5), expect.closeTo(23.7, 5)]);
    expect(goal).toBeNull();
  });

  it('goes around water and swamp', () => {
    plain();
    for (let y = 16; y <= 24; y++) now.tiles[y][23].terrain = TERRAIN.WATER;
    let { player } = pass(6, { x: 26.5, y: 20.5 });
    expect(player.x).toBeCloseTo(26.5, 5);

    plain();
    for (let y = 19; y <= 21; y++) for (let x = 22; x <= 26; x++) now.tiles[y][x].terrain = TERRAIN.SWAMP;
    pass(1, { x: 29.5, y: 20.5 });
    expect(world.current().player.y).not.toBeCloseTo(20.5, 1);
  });

  it('walks into the unknown, and as near as it can get to a spot in the sea', () => {
    const before = { ...now.player };
    const { opened } = pass(3, { x: before.x + 8, y: before.y });
    expect(opened.length).toBeGreaterThan(0);
    plain();
    expect(pass(8, { x: 20.5, y: 0.2 }).player.y).toBeCloseTo(1.5, 5);
  });

  it('gives up the walk when the player steers', () => {
    plain();
    pass(0.2, { x: 40, y: 20.5 });
    pass(0.2, { dx: 0, dy: 1 });
    expect(pass(0.5).player.moving).toBe(false);
  });

  it('keeps enemies still for the first moments, then lets one within two tiles come', () => {
    plain();
    const e = enemy(22.5, 20.5);
    expect(pass(SAFE_START - 0.1).enemies[0].x).toBe(22.5);
    pass(0.1 + ENEMY_PACE);
    expect(e.x).toBeLessThan(21.7);
    expect(e.x).toBeGreaterThan(21.3);
  });

  it('meets an enemy that catches up, once, and starts safe again', () => {
    plain();
    enemy(21.5, 20.5);
    const { met, enemies } = pass(5);
    expect(met).toMatchObject({ name: 'Goblin Raider', color: 'R' });
    expect(enemies).toEqual([]);
    expect(pass(0.1).met).toBeNull();
    enemy(20.6, 20.5);
    expect(pass(SAFE_START - 0.2).met).toBeNull();
  });

  it('is out of reach in a town', () => {
    plain();
    Object.assign(now.tiles[20][20], { structure: 'TOWN', townData: { name: 'Ardestan' } });
    enemy(21.5, 20.5);
    const { met, place, enemies } = pass(5);
    expect(met).toBeNull();
    expect(place).toMatchObject({ kind: 'TOWN', name: 'Ardestan' });
    expect(enemies[0].x).toBeGreaterThanOrEqual(21 + BODY - 1e-9);
  });

  it('never lets an enemy stand in water or on a structure', () => {
    for (let i = 0; i < 60; i++) {
      pass(1);
      for (const e of world.current().enemies) {
        const tile = world.current().tiles[Math.floor(e.y)][Math.floor(e.x)];
        expect(tile.terrain).not.toBe(TERRAIN.WATER);
        expect(tile.structure).toBeNull();
      }
    }
  });

  it('shows only the enemies the player can know of', () => {
    now.enemies = [];
    enemy(now.player.x + 2, now.player.y);
    enemy(now.player.x > 32 ? 5.5 : 58.5, 20.5);
    expect(pass(SLICE).enemies).toHaveLength(1);
  });
});
