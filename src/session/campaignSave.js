// src/session/campaignSave.js
// A campaign as text, and back. docs/SYSTEMS.md, Section 34.7.
//
// Everything a campaign knows is plain data, apart from four things that get a
// mark of their own: tiles, cards, streams of random numbers and sets. The land
// is saved whole instead of grown again from its seed, so a save outlives changes
// to the map maker. Cards are saved by id, so they follow the card data.

import { TERRAIN } from '../engine/MapGenerator.js';
import { CARDS } from './cardPool.js';
import { createSeededRandom } from './seededRandom.js';

/** Goes up when an old save can't be read any more. */
export const FORMAT = 1;

/** A tile with nothing on it. Only what differs from this is saved. */
const BARE = {
  structure: null, revealed: false, manaLink: null, townData: null, dungeonData: null, castleData: null, ruinData: null,
};

const each = (object, change) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, change(value)]));

/** state holds the live parts of the campaign. One of them is the world, with its tiles. */
export function writeSave({ world: { tiles, ...world }, ...state }) {
  const land = new Set(tiles.flat());
  function write(value) {
    if (typeof value === 'function') {
      if (!value.state) throw new Error('This part of the campaign can not be saved.');
      return { $random: value.state() };
    }
    if (value === null || typeof value !== 'object') return value;
    if (land.has(value)) return { $tile: [value.x, value.y] };
    if (value.id && CARDS.get(value.id) === value) return { $card: value.id };
    if (value instanceof Set) return { $set: [...value].map(write) };
    return Array.isArray(value) ? value.map(write) : each(value, write);
  }
  return JSON.stringify({
    format: FORMAT,
    tiles: tiles.map(row => row.map(({ x, y, terrain, ...tile }) => {
      const own = Object.entries(tile).filter(([key, value]) => value !== BARE[key]);
      return { ...each(Object.fromEntries(own), write), terrain: terrain.id };
    })),
    state: write({ world, ...state }),
  });
}

/** The state that went into writeSave. Throws if this text doesn't hold one. */
export function readSave(text) {
  const saved = JSON.parse(text);
  if (saved.format !== FORMAT) throw new Error(`Save format ${saved.format}, not ${FORMAT}`);
  let tiles = null;
  function read(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(read);
    if (value.$random !== undefined) return createSeededRandom(value.$random);
    if (value.$tile) return tiles[value.$tile[1]][value.$tile[0]];
    if (value.$set) return new Set(value.$set.map(read));
    if (!value.$card) return each(value, read);
    if (!CARDS.has(value.$card)) throw new Error(`Unknown card: ${value.$card}`);
    return CARDS.get(value.$card);
  }
  tiles = saved.tiles.map((row, y) => row.map(({ terrain, ...tile }, x) => ({ ...BARE, ...each(tile, read), x, y, terrain: TERRAIN[terrain] })));
  const state = read(saved.state);
  const unknown = [...state.run.deck, ...state.run.binder].find(id => !CARDS.has(id));
  if (unknown) throw new Error(`Unknown card: ${unknown}`);
  state.world.tiles = tiles;
  return state;
}
