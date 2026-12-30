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
import { deckRole } from '../../data/difficulties.js';
import { CHAOTIC, deckIn } from '../../data/decksSpectralChaos.js';
import { HENCHMAN_TABLE, MAGE_ARCHS, MAGE_BOSS_ARCHS, MONSTER_TABLE } from '../../engine/MapGenerator.js';
import { createAscent } from '../ascent.js';
import { THEMES } from '../ascentThemes.js';
import { createCampaign } from '../campaign.js';
import { CARDS, poolFor } from '../cardPool.js';
import { createDungeon } from '../dungeon.js';
import { isBasic } from '../lands.js';
import { createSandbox } from '../sandbox.js';
import { createSeededRandom } from '../seededRandom.js';
import { startingDeck } from '../startingDeck.js';
import { GUESTS } from '../townFolk.js';

const { has } = CARD_SETS.CLASSIC;
/** The names of those that don't belong to Classic. */
const strangers = ids => [...new Set(ids)].filter(id => !has(CARDS.get(id)));
const plain = name => name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

describe('the decks of Spectral Chaos', () => {
  const of = (tiles, kind) => tiles.flat().filter(t => t.structure === kind);

  it('hold cards of the set, 60 of them or 40 for a mage, and four alike at most', () => {
    const decks = Object.entries(ARCHETYPES).filter(([, a]) => a.set);
    expect(decks).toHaveLength(32);
    for (const [key, { deck }] of decks) {
      expect([key, deck.length]).toEqual([key, key.startsWith('SC_BOSS') ? 40 : 60]);
      expect([key, deck.filter(id => !CARD_SETS.SPECTRAL_CHAOS.has(CARDS.get(id)))]).toEqual([key, []]);
      expect([key, deck.filter(id => !isBasic(id) && deck.filter(other => other === id).length > 4)]).toEqual([key, []]);
    }
  });

  it('are what everybody plays there', () => {
    const people = [...Object.values(MONSTER_TABLE).flat(), ...HENCHMAN_TABLE].map(m => m.archKey);
    for (const key of [...people, ...Object.values(MAGE_ARCHS), ...Object.values(MAGE_BOSS_ARCHS), ...GUESTS.map(g => g.deck), 'ARTIFACT_CONTROL', 'FIVE_COLOR_BOMB']) {
      expect(ARCHETYPES[deckIn('SPECTRAL_CHAOS', key)]?.set).toBe('SPECTRAL_CHAOS');
      expect(deckIn('CLASSIC', key)).toBe(key);
    }
    const ascent = createAscent();
    ascent.start(JSON.stringify({ seed: 5, color: 'G', cards: 'SPECTRAL_CHAOS' }));
    for (const { foe } of ascent.current().act.stops) if (foe) expect(foe.deck).toMatch(/^SC_/);
  });

  it('are Chaotic for every third guard of a dungeon, but not for machines', () => {
    const campaign = createCampaign();
    const seen = { guards: 0, chaotic: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      campaign.start(JSON.stringify({ seed, color: 'R', cards: 'SPECTRAL_CHAOS' }));
      for (const tile of of(campaign.world.current().tiles, 'DUNGEON')) {
        createDungeon({ ...campaign, run: campaign.current(), roll: n => Math.floor(campaign.current().random() * n) }, {}).enter(tile);
        for (const { name, deck } of campaign.current().dungeon.foes) {
          seen.guards++;
          if (!CHAOTIC.includes(deck)) continue;
          seen.chaotic++;
          expect(['Iron Sentinel', 'Clockwork Guardian']).not.toContain(name);
        }
      }
    }
    expect(seen.chaotic / seen.guards).toBeGreaterThan(0.25);
    expect(seen.chaotic / seen.guards).toBeLessThan(0.36);
  });
});

describe('the Classic cards', () => {
  it('are exactly those of the original game', () => {
    const original = readFileSync('scryfall/Shandalar Cardpool.txt', 'utf8').split(/\r?\n/).map(line => plain(line)).filter(Boolean);
    expect(CARD_DB.filter(has).map(c => plain(c.name)).sort()).toEqual([...new Set(original)].sort());
  });

  it('fill the decks of all enemies and the themes of the Ascent', () => {
    for (const [name, { deck, set }] of Object.entries(ARCHETYPES)) if (!set) expect([name, strangers(deck)]).toEqual([name, []]);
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

it('a campaign deck has its share of creatures that can attack, most of them cheap, and some artifacts', () => {
  for (const cards of ['CLASSIC', 'SPECTRAL_CHAOS']) {
    for (let seed = 1; seed <= 20; seed++) {
      for (const color of 'WUBRG') {
        const deck = startingDeck({ color, difficulty: 'APPRENTICE', seed, ante: false, random: createSeededRandom(seed), cards })
          .map(id => CARDS.get(id));
        expect(deck.filter(c => !c.color && !c.type.includes('Land')).length).toBeGreaterThanOrEqual(2);
        const roles = deck.map(deckRole);
        const cheap = roles.filter(r => r === 'cheapCreature').length;
        // 28 to 32 cards, of them 16 to 19 spells.
        expect(cheap + roles.filter(r => r === 'bigCreature').length).toBeGreaterThanOrEqual(9);
        expect(cheap).toBeGreaterThanOrEqual(6);
      }
    }
  }
});

it('a journey only starts with a card set there is', () => {
  expect(() => createAscent().start(JSON.stringify({ seed: 1, cards: 'NOPE' }))).toThrow(/Unknown start/);
});
