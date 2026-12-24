/**
 * @module-tag engine
 * @module-tag overworld
 */
// The campaign against docs/SYSTEMS.md, Sections 22 to 27 and 34.

import { beforeEach, describe, expect, it } from 'vitest';
import { isLand } from '../../engine/DuelCore.js';
import { createCampaign } from '../campaign.js';
import { CARDS } from '../cardPool.js';
import { unsupportedCards } from '../cardSupport.js';

let campaign;
beforeEach(() => { campaign = createCampaign(); });

const start = (seed, setup = {}) => JSON.parse(campaign.start(JSON.stringify({ seed, ...setup })));
const pass = (slices, input = {}) => JSON.parse(campaign.pass(slices, JSON.stringify(input)));
const choose = id => JSON.parse(campaign.choose(id));
const finish = (won, life = 7) => JSON.parse(campaign.finishDuel(JSON.stringify({ won, life })));
const world = () => campaign.world.current();
const tiles = () => world().tiles.flat();

/** Puts one enemy on top of the player and lets it catch them. */
function meet(over = {}) {
  const { player } = world();
  world().safe = 0;
  world().enemies = [{ id: 900, x: player.x, y: player.y, dir: [0, 1], moving: false, goal: null, wait: 99,
    tier: 1, name: 'Hill Giant', archKey: 'RED_BURN', color: 'R', henchman: false, ...over }];
  return pass(1);
}

describe('@engine @overworld Campaign', () => {
  describe('the start', () => {
    it('gives each difficulty its life and each color its gold', () => {
      expect(start(7).view.you).toMatchObject({ color: 'R', life: 20, maxLife: 20, gold: 40 });
      expect(start(7, { color: 'U', difficulty: 'WIZARD' }).view.you).toMatchObject({ color: 'U', life: 10, gold: 50 });
      expect(() => start(7, { color: 'X' })).toThrow('Unknown start');
    });

    it('deals 40 cards the duel can play, no more than four alike, the same for the same seed', () => {
      for (const color of ['W', 'U', 'B', 'R', 'G']) {
        start(11, { color });
        const { deck } = campaign.current();
        expect(deck).toHaveLength(start(11, { color }).view.you.deck);
        expect(campaign.current().deck).toEqual(deck);
        expect(unsupportedCards(deck.map(id => CARDS.get(id)))).toEqual([]);
        const spells = deck.filter(id => !isLand(CARDS.get(id)));
        expect(Math.max(...spells.map(id => spells.filter(x => x === id).length))).toBeLessThanOrEqual(4);
      }
    });
  });

  describe('a meeting', () => {
    it('opens a window and stops the clock until it is answered', () => {
      start(7);
      const { window, time } = meet();
      expect(window).toMatchObject({ kind: 'encounter', title: 'Hill Giant', color: 'R' });
      expect(pass(30).time).toBe(time);
      expect(window.choices.map(c => c.id)).toEqual(['fight', 'pay', 'withdraw']);
    });

    it('takes gold to be let go, if there is enough', () => {
      start(7);
      const price = Number(meet().window.choices.find(c => c.id === 'pay').label.match(/\d+/)[0]);
      expect(price).toBeGreaterThanOrEqual(15);
      expect(price).toBeLessThan(25);
      expect(choose('pay')).toMatchObject({ window: null, you: { gold: 40 - price } });
      campaign.current().you.gold = 3;
      meet();
      expect(() => choose('pay')).toThrow('can be chosen');
      expect(choose('withdraw')).toMatchObject({ window: null, duel: null, you: { gold: 3 } });
    });

    it('sets up the duel from what the player has', () => {
      start(7, { difficulty: 'MAGICIAN' });
      campaign.current().you.life = 9;
      meet({ tier: 2 });
      const { duel, window } = choose('fight');
      expect(window).toBeNull();
      expect(duel).toMatchObject({ opponent: 'RED_BURN', life: 9, opponentLife: 20, playerDeck: campaign.current().deck });
      const { time } = world();
      pass(30);
      expect(world().time).toBe(time);
    });
  });

  describe('after the duel', () => {
    it('keeps the life left, pays gold, and offers a card or a clue', () => {
      start(7);
      meet();
      choose('fight');
      const { you, window } = finish(true, 13);
      expect(you).toMatchObject({ life: 13, redAmulets: 1 });
      expect(you.gold).toBeGreaterThanOrEqual(45);
      expect(you.gold).toBeLessThan(60);
      expect(CARDS.get(window.cards[0].card).color).toBe('R');
      expect(choose('card').you.binder).toBe(1);
      expect(campaign.current().binder).toEqual([window.cards[0].card]);
    });

    it('puts a dungeon on the map for a clue', () => {
      start(7);
      meet();
      choose('fight');
      finish(true);
      const { found, window } = choose('clue');
      expect(window).toBeNull();
      expect(found).toEqual([expect.objectContaining({ kind: 'DUNGEON' })]);
      expect(world().tiles[found[0].y][found[0].x]).toMatchObject({ revealed: true, dungeonData: { clued: true } });
    });

    it('brings in a new enemy out of sight', () => {
      start(7);
      meet();
      choose('fight');
      finish(true);
      expect(world().enemies).toHaveLength(1);
      const [{ x, y, tier }] = world().enemies;
      expect(tier).toBeLessThanOrEqual(2);
      expect(world().tiles[Math.floor(y)][Math.floor(x)].revealed).toBe(false);
    });

    it('leaves a beaten player with half their maximum life, no reward, and a moment of peace', () => {
      start(7);
      meet();
      choose('fight');
      const { you, window } = finish(false, -4);
      expect(you).toMatchObject({ life: 10, gold: 40 });
      expect(window).toBeNull();
      expect(world().safe).toBeGreaterThan(1);
      expect(() => finish(true)).toThrow('No duel');
    });
  });

  it('changes nothing when a duel breaks down', () => {
    start(7);
    meet();
    choose('fight');
    expect(finish(null, undefined)).toMatchObject({ window: null, duel: null, you: { life: 20, gold: 40 } });
  });

  it('is the same journey for the same seed and the same choices', () => {
    const play = () => {
      start(21);
      const seen = [];
      for (let i = 0; i < 400; i++) {
        const goal = tiles().filter(t => t.structure === 'TOWN')[i % 7];
        let v = pass(10, i % 20 ? {} : { x: goal.x + 0.5, y: goal.y + 0.5 });
        if (v.window) v = choose(v.window.choices.find(c => ['fight', 'card', 'leave'].includes(c.id)).id);
        if (v.duel) v = finish(i % 2 === 0, 10);
        seen.push([v.time, v.player.x, v.you.gold, v.you.binder]);
      }
      return seen;
    };
    expect(play()).toEqual(play());
  });
});
