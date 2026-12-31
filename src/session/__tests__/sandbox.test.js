/**
 * @module-tag engine
 */
// The sandbox: picking a hand, and the duel that starts with it.

import { beforeEach, describe, expect, it } from 'vitest';
import { MOST, createSandbox, landsFor } from '../sandbox.js';
import { TEST_DECKS } from '../testDecks.js';
import { createDuelHost } from '../duelHost.js';
import { CARD_SETS } from '../../data/cardSets.js';
import { CARDS } from '../cardPool.js';
import { unsupportedCards } from '../cardSupport.js';
import { createDuelFlow } from '../duelFlow.js';
import { createDuelHost } from '../duelHost.js';

let sandbox;
beforeEach(() => { sandbox = createSandbox(); });
const open = () => JSON.parse(sandbox.open());
const choose = id => JSON.parse(sandbox.choose(id));
const group = (window, name) => window.cards.filter(c => c.group === name);

describe('@engine The sandbox', () => {
  it('counts lands as the web sandbox does', () => {
    expect(landsFor(['serra_angel', 'lightning_bolt'])).toEqual(['plains', 'plains', 'mountain', 'mountain', 'mountain', 'mountain']);
    expect(landsFor(['black_lotus', 'forest'])).toEqual([]);
    expect(landsFor(['jayemdae_tome'])).toEqual(['island', 'island', 'island', 'island']);
  });

  it('picks cards, puts them back, and stops at a full hand', () => {
    open();
    let { window } = choose('in:serra_angel');
    expect(group(window, 'Your hand').map(c => c.card)).toEqual(['serra_angel']);
    expect(window.lines[1]).toBe('1 card, and 5 lands to cast them.');
    expect(group(choose('out:serra_angel').window, 'Your hand')).toEqual([]);
    for (let i = 0; i < MOST; i++) ({ window } = choose('in:island'));
    expect(group(window, 'Your hand')).toMatchObject([{ card: 'island', copies: MOST }]);
    expect(() => choose('in:island')).toThrow();
  });

  it('offers ante cards only for ante', () => {
    const offered = window => window.cards.some(c => c.card === 'contract_from_below');
    expect(offered(open().window)).toBe(false);
    expect(offered(choose('ante').window)).toBe(true);
    choose('in:contract_from_below');
    expect(group(choose('ante').window, 'Your hand')).toEqual([]);
  });

  it('remembers the table and leaves with nothing', () => {
    open();
    const { kind, choices } = choose('deck').window;
    expect(kind).toBe('decks');
    // The host sorts them by color. Only the way back has none.
    expect(choices.filter(c => c.color === undefined).map(c => c.id)).toEqual(['back']);
    expect(choices.find(c => c.id === 'BOSS_BLUE').color).toBe('U');
    choose('BOSS_BLUE');
    choose('in:shivan_dragon');
    expect(choose('back')).toEqual({ window: null, duel: null });
    expect(group(open().window, 'Your hand')).toHaveLength(1);
    expect(choose('play').duel).toMatchObject({ playerArchetype: 'BOSS_BLUE', opponent: 'WHITE_WEENIE' });
  });

  it.each([1, 4, 7])('starts the duel with %i chosen cards in hand', count => {
    open();
    for (let i = 0; i < count; i++) choose('in:serra_angel');
    const { duel } = choose('play');
    const flow = createDuelFlow(createDuelHost());
    const { view } = JSON.parse(flow.begin(JSON.stringify({ ...duel, seed: 3, ruleset: 'MODERN' })));
    expect(view.you.hand.filter(c => c.id === 'serra_angel')).toHaveLength(count);
    expect(view.you.hand).toHaveLength(Math.max(7, duel.hand.length));
    expect(new Set(view.you.hand.map(c => c.iid)).size).toBe(view.you.hand.length);
    let step;
    do { step = JSON.parse(flow.next()); } while (!step.waiting);
    expect(step.waiting.kind).toBe('main');
  });

  it('has a table for each card set, with only its cards and decks', () => {
    open();
    choose('in:serra_angel');
    const { window } = JSON.parse(sandbox.open('SPECTRAL_CHAOS'));
    expect(group(window, 'Your hand')).toEqual([]);
    expect(window.cards.filter(c => !CARD_SETS.SPECTRAL_CHAOS.has(CARDS.get(c.card)))).toEqual([]);
    const decks = choose('deck').window.choices.filter(c => c.id !== 'back');
    expect([decks.length, decks.filter(d => !d.id.startsWith('SC_'))]).toEqual([32, []]);
    choose('back');
    choose('in:ghost_rider');
    expect(choose('play').duel).toMatchObject({ playerArchetype: 'SC_WAR_MAGE', opponent: 'SC_PEGASUS_CAVALRY', hand: ['plains', 'plains', 'plains', 'ghost_rider'] });
    expect(group(open().window, 'Your hand').map(c => c.card)).toEqual(['serra_angel']);
  });

  it('starts a normal duel without a chosen hand', () => {
    open();
    const flow = createDuelFlow(createDuelHost());
    flow.begin(JSON.stringify({ ...choose('play').duel, seed: 3 }));
    expect(JSON.parse(flow.next()).waiting.kind).toBe('mulligan');
  });

  it('starts every card test with its cards in both hands', () => {
    for (const test of TEST_DECKS) {
      expect(unsupportedCards([...test.hand, ...(test.foeHand ?? [])].map(id => CARDS.get(id)))).toEqual([]);
      const host = createDuelHost();
      host.start(JSON.stringify({ seed: 1, ...choose(`run:${test.id}`).duel }));
      expect(host.current().p.hand.map(c => c.id)).toEqual(expect.arrayContaining(test.hand));
      expect(host.current().o.hand.map(c => c.id)).toEqual(expect.arrayContaining(test.foeHand ?? []));
      // A hand has to pay the colors of each of its cards, from its own Moxes and the lands of the deck.
      for (const [w, ids] of [['p', test.hand], ['o', test.foeHand ?? []]]) {
        const { hand, lib } = host.current()[w];
        const lands = new Set([...hand, ...lib].filter(c => /Land/.test(c.type)).flatMap(c => c.produces ?? []));
        const moxes = ids.map(id => CARDS.get(id)).filter(c => /^mox_/.test(c.id)).flatMap(c => c.activated.mana);
        const short = ids.filter(id => [...'WUBRG'].some(color => !lands.has(color)
          && (CARDS.get(id).cost ?? '').split(color).length - 1 > moxes.filter(m => m === color).length));
        expect(short, `${test.id}, ${w}`).toEqual([]);
      }
      host.end();
    }
  });
});
