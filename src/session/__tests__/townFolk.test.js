/**
 * @module-tag engine
 * @module-tag overworld
 */
// What towns say about themselves, and who works there.
import { ARCHETYPES } from '../../data/cards.js';
import { describe, expect, it } from 'vitest';
import { LARGE_LAND, MONSTER_TABLE, generateMap } from '../../engine/MapGenerator.js';
import { EVENTS, GUESTS, HISTORY, THIEF, keeperOf, townLines } from '../townFolk.js';

const tile = (name, id = 'PLAINS', manaLink = null) => ({ townData: { name }, terrain: { id }, manaLink });
const SERVICES = ['shop', 'sell', 'inn', 'sage', 'market', 'gems', 'guild'];

describe('@engine Townsfolk', () => {
  it('knows a story for every town on the map', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const { townData } of [...generateMap(seed).tiles.flat(), ...generateMap(seed, [], LARGE_LAND).tiles.flat()].filter(t => t.structure === 'TOWN')) expect(HISTORY, townData.name).toHaveProperty(townData.name);
    }
  });

  it('says the same about a town each time, and has words for a name it does not know', () => {
    expect(townLines(tile('Ravenscar', 'ISLAND'))).toEqual(townLines(tile('Ravenscar', 'ISLAND')));
    expect(townLines(tile('Nowhere'))[0]).toContain('Nowhere');
    for (const land of ['PLAINS', 'FOREST', 'ISLAND', 'SWAMP', 'MOUNTAIN', 'WATER']) expect(townLines(tile('Fenwick', land)).every(Boolean)).toBe(true);
  });

  it('puts somebody behind every counter, also under a mage', () => {
    for (const name of Object.keys(HISTORY)) {
      for (const held of [null, 'W', 'U', 'B', 'R', 'G']) {
        for (const service of SERVICES) {
          const { who, says } = keeperOf(tile(name, 'SWAMP', held), service);
          expect(who).toMatch(/^[A-Z][A-Za-z ]+, [a-z ]+$/);
          expect(says.length).toBeGreaterThan(5);
        }
      }
    }
    expect(keeperOf(tile('Fenwick'), 'leave')).toBeNull();
  });

  it('has the shopkeeper buy as well as sell', () => {
    const [sells, buys] = ['shop', 'sell'].map(service => keeperOf(tile('Oakhearth'), service));
    expect(buys).toMatchObject({ who: sells.who, service: 'shop' });
  });

  it('has guests and a thief who are nobody from the road, with decks that exist', () => {
    const met = Object.values(MONSTER_TABLE).flat();
    for (const name of [...GUESTS.map(g => g.name), THIEF]) expect(met.map(m => m.name)).not.toContain(name);
    for (const { deck } of GUESTS) expect(ARCHETYPES[deck]).toBeDefined();
  });

  it('writes in plain letters', () => {
    const words = [...Object.values(HISTORY), ...Object.values(EVENTS), ...GUESTS.map(g => g.says), ...Object.keys(HISTORY).flatMap(name => SERVICES.map(s => keeperOf(tile(name), s).says))];
    for (const line of words) expect(line).toMatch(/^[\x20-\x7e]+$/);
  });
});
