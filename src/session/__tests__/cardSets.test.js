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
import { CARD_DB_PREMODERN } from '../../data/cardsPremodern.js';
import { FRIENDS, deckRole } from '../../data/difficulties.js';
import { CHAOTIC, deckIn } from '../../data/decksSpectralChaos.js';
import { HENCHMAN_TABLE, MAGE_ARCHS, MAGE_BOSS_ARCHS, MONSTER_TABLE } from '../../engine/MapGenerator.js';
import { createAscent } from '../ascent.js';
import { THEMES } from '../ascentThemes.js';
import { createCampaign } from '../campaign.js';
import { CARDS, byChance, poolFor } from '../cardPool.js';
import { MARKET, QUESTS, cardPrice } from '../campaignPlaces.js';
import { createDungeon } from '../dungeon.js';
import { isBasic } from '../lands.js';
import { DUEL_SETS, SET_CHOICES } from '../rules.js';
import { createSandbox } from '../sandbox.js';
import { createSeededRandom } from '../seededRandom.js';
import { LONELY, startingDeck } from '../startingDeck.js';

const { has } = CARD_SETS.CLASSIC;
/** The names of those that don't belong to Classic. */
const strangers = ids => [...new Set(ids)].filter(id => !has(CARDS.get(id)));
const plain = name => name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

const of = (tiles, kind) => tiles.flat().filter(t => t.structure === kind);

describe('Premodern', () => {
  it('has what is built of its cards, and only single duels have it so far', () => {
    const legal = new Set(CARD_DB_PREMODERN.filter(c => c.legal).map(c => c.id));
    const built = [...CARDS.values()].filter(c => c.set !== 'SPECTRAL_CHAOS' && legal.has(c.id));
    expect([...CARDS.values()].filter(CARD_SETS.PREMODERN.has).map(c => c.id).sort()).toEqual(built.map(c => c.id).sort());
    expect([SET_CHOICES, DUEL_SETS].map(sets => sets.map(s => s.name))).toEqual([['Classic', 'Spectral Chaos'], ['Classic', 'Spectral Chaos', 'Premodern']]);
  });

  it('has decks of 60 legal cards, or 40 for a mage', () => {
    for (const [key, { deck }] of Object.entries(ARCHETYPES).filter(([, a]) => a.set === 'PREMODERN')) {
      const wrong = deck.filter(id => !CARD_SETS.PREMODERN.has(CARDS.get(id)) || (!isBasic(id) && deck.filter(other => other === id).length > 4));
      expect([key, deck.length, wrong]).toEqual([key, key.startsWith('PM_BOSS') ? 40 : 60, []]);
    }
  });
});

describe('the decks of Spectral Chaos', () => {
  it('hold cards of the set, 60 of them or 40 for a mage, and four alike at most', () => {
    const decks = Object.entries(ARCHETYPES).filter(([, a]) => a.set === 'SPECTRAL_CHAOS');
    expect(decks).toHaveLength(32);
    for (const [key, { deck }] of decks) {
      expect([key, deck.length]).toEqual([key, key.startsWith('SC_BOSS') ? 40 : 60]);
      expect([key, deck.filter(id => !CARD_SETS.SPECTRAL_CHAOS.has(CARDS.get(id)))]).toEqual([key, []]);
      expect([key, deck.filter(id => !isBasic(id) && deck.filter(other => other === id).length > 4)]).toEqual([key, []]);
    }
  });

  it('are what everybody plays there', () => {
    const people = [...Object.values(MONSTER_TABLE).flat(), ...HENCHMAN_TABLE].map(m => m.archKey);
    for (const key of [...people, ...Object.values(MAGE_ARCHS), ...Object.values(MAGE_BOSS_ARCHS), 'ARTIFACT_CONTROL', 'FIVE_COLOR_BOMB']) {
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
        createDungeon({ ...campaign, draw: () => ({ name: 'Guard', archKey: 'REEF_DANCER' }), run: campaign.current(), roll: n => Math.floor(campaign.current().random() * n) }, {}).enter(tile);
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

describe('a journey with Spectral Chaos', () => {
  const chaos = 'SPECTRAL_CHAOS';

  it('starts without cards that do nothing alone, and with a friend for a second color', () => {
    expect([...LONELY].filter(id => !CARDS.has(id))).toEqual([]);
    for (let seed = 1; seed <= 20; seed++) {
      for (const color of 'WUBRG') {
        const ids = startingDeck({ color, difficulty: 'MAGICIAN', seed, ante: false, random: createSeededRandom(seed), cards: chaos });
        const colors = new Set(ids.map(id => CARDS.get(id).color).filter(c => c && c !== color));
        expect(colors.size).toBe(1);
        expect(FRIENDS[color]).toContain([...colors][0]);
        const ascent = createAscent();
        ascent.start(JSON.stringify({ seed, color, cards: chaos }));
        const first = ascent.current().deck;
        expect([first.length, first.filter(isBasic).length]).toEqual([29, 12]);
        expect(first.filter(id => !isBasic(id) && (CARDS.get(id).color !== color || CARDS.get(id).rarity === 'R'))).toEqual([]);
        expect([...ids, ...first].filter(id => LONELY.has(id))).toEqual([]);
      }
    }
  });

  it('has prizes of its own', () => {
    const { treasures } = CARD_SETS[chaos];
    expect(treasures.cards.filter(id => !CARD_SETS[chaos].has(CARDS.get(id)))).toEqual([]);
    const campaign = createCampaign();
    const sold = new Map();
    const quests = new Set();
    for (let seed = 1; seed <= 25; seed++) {
      campaign.start(JSON.stringify({ seed, color: 'R', cards: chaos }));
      for (const tile of of(campaign.world.current().tiles, 'TOWN')) {
        if (tile.townData.offer?.card) quests.add(tile.townData.offer.card);
        campaign.current().page = ['market', tile];
        for (const { card, label } of JSON.parse(campaign.pass(0, '{}')).window.cards) sold.set(card, label);
      }
    }
    expect(quests).toEqual(new Set(['swords_to_plowshares_spectral', 'satans_reward']));
    expect(QUESTS.filter(q => q.card)).toHaveLength(2);
    for (const id of treasures.cards) expect([id, sold.get(id)]).toEqual([id, `${MARKET.power} gold`]);
  });

  it('has very rare cards, which turn up half as often and cost half as much again', () => {
    expect([...CARDS.values()].filter(c => c.veryRare)).toHaveLength(121);
    const [often, seldom] = [{ id: 'a', cmc: 2, rarity: 'R' }, { id: 'b', cmc: 2, rarity: 'R', veryRare: true }];
    expect(byChance([often, seldom])).toEqual([often, often, seldom]);
    expect([cardPrice(often), cardPrice(seldom)]).toEqual([48, 72]);
  });
});

it('a journey only starts with a card set there is', () => {
  expect(() => createAscent().start(JSON.stringify({ seed: 1, cards: 'NOPE' }))).toThrow(/Unknown start/);
});
