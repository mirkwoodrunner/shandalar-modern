// src/session/__tests__/lands.test.js
// docs/SYSTEMS.md, Sections 34.6 and 35.3.
/**
 * @module-tag overworld
 */

import { describe, expect, it } from 'vitest';
import { ARCHETYPES } from '../../data/cards.js';
import { createAscent } from '../ascent.js';
import { createCampaign } from '../campaign.js';
import { specialtyOf } from '../campaignPlaces.js';
import { balanced, basicOf, isBasic, mixedLands } from '../lands.js';

const lands = (deck, ...more) => balanced(deck, ...more).filter(isBasic).sort();
const of = (n, id) => Array(n).fill(id);

describe('balanced lands', () => {
  it.each([
    ['one color', of(6, 'lightning_bolt'), of(4, 'mountain')],
    ['none left over from other colors', [...of(6, 'lightning_bolt'), ...of(9, 'island')], of(4, 'mountain')],
    ['one land for a color with a single card', [...of(8, 'counterspell'), 'lightning_bolt'], [...of(5, 'island'), 'mountain']],
    ['a dual land for both of its colors', [...of(3, 'lightning_bolt'), ...of(3, 'giant_growth'), ...of(2, 'taiga')], ['forest', 'mountain']],
    ['cards without a color', of(3, 'ornithopter'), of(2, 'plains')],
  ])('%s', (_, deck, expected) => expect(lands(deck, 'W')).toEqual(expected));

  it('come and go one by one, except the one of an ascension level', () => {
    const ascent = createAscent();
    ascent.start(JSON.stringify({ seed: 5, color: 'R', level: 10 }));
    const run = ascent.current();
    run.page = null;
    run.deck = ['mountain', run.curse, 'lightning_bolt'];
    ascent.open('deck');
    ascent.choose('in:mountain');
    ascent.choose('in:mountain');
    ascent.choose('out:mountain');
    expect(run.deck.filter(isBasic).sort()).toEqual([run.curse, 'mountain', 'mountain'].sort());
    expect(() => ascent.choose(`out:${run.curse}`)).toThrow();
    expect(() => ascent.choose('lightning_bolt')).toThrow();
  });

  it('keeps the land that an ascension level put into the deck', () => {
    const ascent = createAscent();
    ascent.start(JSON.stringify({ seed: 5, color: 'R', level: 10 }));
    const run = ascent.current();
    run.page = null;
    run.deck = [...of(20, 'mountain'), run.curse, ...of(6, 'lightning_bolt')];
    ascent.open('deck');
    ascent.choose('balance');
    expect(run.deck.filter(isBasic).sort()).toEqual([run.curse, ...of(3, 'mountain')].sort());
  });
});

describe('lands for two colors', () => {
  it('has those of each card set', () => {
    const names = (cards, color) => mixedLands(cards, color).map(c => c.id).sort();
    expect(names('CLASSIC', 'U')).toEqual(['city_of_brass', 'tropical_island', 'tundra', 'underground_sea', 'volcanic_island']);
    expect(names('SPECTRAL_CHAOS', 'U')).toEqual(['coral_reef_spectral', 'promontory']);
  });

  it('are in some shops, and the basic land of the town in every one', () => {
    const campaign = createCampaign();
    campaign.start(JSON.stringify({ seed: 3, color: 'R' }));
    const run = campaign.current();
    const towns = campaign.world.current().tiles.flat().filter(t => t.townData && !t.manaLink);
    let found = 0;
    for (let i = 0; i < 300; i++) {
      const tile = towns[i % towns.length];
      delete tile.townData.settled;
      run.page = null;
      run.random();
      campaign.world.current().enemies = [];
      campaign.world.jump(tile);
      campaign.world.current().visited = null;
      campaign.pass(1, '{}');
      const { mixed } = tile.townData;
      if (mixed) found++;
      if (run.page[0] !== 'town') continue; // A thief comes first.
      const shelf = JSON.parse(campaign.choose('shop')).window.cards.map(c => c.card);
      const color = specialtyOf(tile);
      expect(shelf).toContain(basicOf(color).id);
      expect(shelf.filter(id => mixedLands('CLASSIC', color).some(c => c.id === id))).toEqual(mixed ? [mixed.id] : []);
    }
    expect(found).toBeGreaterThan(70);
    expect(found).toBeLessThan(130);
  });
});
