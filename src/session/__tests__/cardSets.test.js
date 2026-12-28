/**
 * @module-tag engine
 * @module-tag overworld
 */
// src/session/__tests__/cardSets.test.js
// Classic is the original game with its expansions, and nothing a new journey deals out is from anywhere else.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARCHETYPES, CARD_DB } from '../../data/cards.js';
import { CARD_SETS } from '../../data/cardSets.js';
import { createAscent } from '../ascent.js';
import { THEMES } from '../ascentThemes.js';
import { CARDS, poolFor } from '../cardPool.js';
import { createSandbox } from '../sandbox.js';
import { createSeededRandom } from '../seededRandom.js';
import { startingDeck } from '../startingDeck.js';

const { has } = CARD_SETS.CLASSIC;
/** The names of those that don't belong to Classic. */
const strangers = ids => [...new Set(ids)].filter(id => !has(CARDS.get(id)));
const plain = name => name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

describe('the Classic cards', () => {
  it('are exactly those of the original game', () => {
    const original = readFileSync('scryfall/Shandalar Cardpool.txt', 'utf8').split(/\r?\n/).map(line => plain(line)).filter(Boolean);
    expect(CARD_DB.filter(has).map(c => plain(c.name)).sort()).toEqual([...new Set(original)].sort());
  });

  it('fill the decks of all enemies and the themes of the Ascent', () => {
    for (const [name, { deck }] of Object.entries(ARCHETYPES)) expect([name, strangers(deck)]).toEqual([name, []]);
    expect(strangers(Object.values(THEMES).flatMap(themes => Object.values(themes).flat()))).toEqual([]);
  });

  it('are all that shops, rewards and the sandbox have', () => {
    for (const ante of [true, false]) expect(strangers(poolFor(ante).map(c => c.id))).toEqual([]);
    expect(strangers(JSON.parse(createSandbox().open()).window.cards.map(c => c.card))).toEqual([]);
  });

  it('are all a player sets out with', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const color of 'WUBRG') {
        for (const difficulty of ['APPRENTICE', 'WIZARD']) {
          const deck = startingDeck({ color, difficulty, seed, ante: true, random: createSeededRandom(seed) });
          expect(strangers(deck)).toEqual([]);
        }
        const ascent = createAscent();
        ascent.start(JSON.stringify({ seed, color }));
        expect(strangers(ascent.current().deck)).toEqual([]);
      }
    }
  });
});

it('a journey only starts with a card set there is', () => {
  expect(() => createAscent().start(JSON.stringify({ seed: 1, cards: 'NOPE' }))).toThrow(/Unknown start/);
});
