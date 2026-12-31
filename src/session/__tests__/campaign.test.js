/**
 * @module-tag engine
 * @module-tag overworld
 */
// The campaign against docs/SYSTEMS.md, Sections 22 to 27 and 34.

import { beforeEach, describe, expect, it } from 'vitest';
import { isLand } from '../../engine/DuelCore.js';
import { mixLevel } from '../../data/roster.js';
import { RAMP, createCampaign } from '../campaign.js';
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
      campaign.current().lairs = ['a', 'b']; // Far enough along to meet the second strength.
      meet({ tier: 2 });
      const { duel, window } = choose('fight');
      expect(window).toBeNull();
      expect(duel).toMatchObject({ opponent: 'RED_BURN', life: 9, opponentLife: 17, playerDeck: campaign.current().deck });
      const { time } = world();
      pass(30);
      expect(world().time).toBe(time);
    });

    const against = over => {
      Object.assign(campaign.current(), { page: null, duel: null });
      meet(over);
      return choose('fight').duel;
    };
    const lairs = n => { campaign.current().lairs = Array(n).fill('a'); };

    it('has only the two weakest levels roaming a new land, and each level its own life', () => {
      start(7);
      expect(world().enemies.length).toBeGreaterThan(0);
      for (const enemy of world().enemies) expect([1, 2]).toContain(enemy.level);
      expect(against({ level: 9, tier: 3, archKey: 'MANDURANG', name: 'Mandurang', color: 'B' }))
        .toMatchObject({ opponent: 'MANDURANG', opponentLife: 20 });
    });

    it('mixes in the level below and above the usual one, which rises with every lair', () => {
      const at = (n, r) => mixLevel(n, () => r);
      expect([at(0, 0), at(0, 0.5), at(0, 0.9)]).toEqual([1, 1, 2]);
      expect([at(4, 0), at(4, 0.5), at(4, 0.9)]).toEqual([4, 5, 6]);
      expect([at(12, 0), at(12, 0.5), at(12, 0.9)]).toEqual([8, 9, 9]);
    });

    it('holds a henchman down to the mix until it has been into some lairs', () => {
      start(7);
      const priest = { tier: 4, archKey: 'HIGH_PRIEST', name: 'High Priest', color: 'W', henchman: true };
      expect(['PEGASUS_CAVALRY', 'PRIESTESS']).toContain(against(priest).opponent);
      lairs(RAMP[1]);
      expect(against(priest).opponent).toBe('HIGH_PRIEST');
    });
  });

  describe('after the duel', () => {
    it('keeps the life left, pays gold, and offers a card or a clue', () => {
      start(8);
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

  describe('the chronicle', () => {
    const open = () => JSON.parse(campaign.open('chronicle')).window;

    it('keeps what the player was told, the newest first, and when', () => {
      expect(start(7).view.menu.map(m => m.id)).toContain('chronicle');
      meet();
      choose('fight');
      world().time = 61.5;
      finish(true);
      choose('card');
      const { rows } = open();
      expect(rows.at(-1)).toEqual({ text: 'You enter Shandalar.', note: '0:00', tone: 'info' });
      expect(rows.at(-2).text).toBe('You fight Hill Giant.');
      expect(rows.at(-3)).toMatchObject({ text: expect.stringMatching(/^Victory\./), note: '1:01', tone: 'good' });
      expect(rows[0].text).toMatch(/joins your collection/);
      expect(choose('leave').window).toBeNull();
    });

    it('does not grow forever', () => {
      start(7);
      const { chronicle } = campaign.current();
      while (chronicle.length < 200) chronicle.push({ time: 0, text: 'x', tone: 'info' });
      meet();
      choose('withdraw');
      const { rows } = open();
      expect(rows).toHaveLength(200);
      expect(rows[0].text).toBe('You withdraw.');
    });
  });

  describe('relics from earlier campaigns', () => {
    it('work from the start, and unknown ones are left out', () => {
      const { view } = start(7, { relics: ['ward', 'amulet', 'amulet', 'no_such_relic'] });
      expect(view).toMatchObject({ relics: ['amulet', 'ward'], threshold: 5, you: { life: 25, maxLife: 25 } });
      expect(view.menu.map(m => m.id)).toContain('magic');
      expect(start(7).view).toMatchObject({ relics: [], threshold: 3, you: { maxLife: 20 } });
    });

    it('are not taken twice', () => {
      start(7, { relics: ['amulet'] });
      campaign.world.jump(tiles().find(t => t.castleData?.color === 'B'));
      Object.assign(world(), { enemies: [], visited: null });
      pass(1);
      choose('challenge');
      choose('fight');
      const view = finish(true, 12);
      expect(view.window.lines[0]).toBe('You already carry Amulet of Life.');
      expect(view).toMatchObject({ relics: ['amulet'], you: { life: 12, maxLife: 25 } });
    });
  });

  describe('the score', () => {
    /** Beats Arzakon with this much done. */
    function end(setup, done) {
      start(7, setup);
      Object.assign(campaign.current(), { deck: ['mountain'], binder: ['lightning_bolt'], ...done });
      campaign.current().page = ['encounter', { deck: 'RED_BURN', name: 'Arzakon', life: 1 }, ['arzakon'], null];
      choose('fight');
      return finish(true);
    }

    it('counts as in the web game', () => {
      const view = end({}, { defeated: ['W', 'U', 'B', 'R', 'G'], cleared: 2, saved: 3, seized: 4, binder: ['black_lotus'] });
      expect(view.score).toBe(1000 + 250 + 20 + 15 + 4 + 100 - 100);
      expect(view.window.rows.map(r => `${r.text} ${r.note}`)).toEqual([
        'Shandalar freed 1,000', 'Mages defeated: 5 250', 'Dungeons cleared: 2 20', 'Towns saved: 3 15', 'Cards owned: 2 4',
        'Of the Power Nine: 1 100', 'Towns lost to mages: 4 -100', 'Score 1,289']);
      expect(view.window.lines).toEqual(['Arzakon is defeated.']);
    });

    it('counts the treasures of the card set', () => {
      const { window } = end({ cards: 'SPECTRAL_CHAOS' }, { binder: ['thought_stone', 'discovered_country', 'black_lotus'] });
      expect(window.rows.map(r => `${r.text} ${r.note}`)).toContain('Of the Nine Treasures: 2 200');
    });

    it('is never below zero, and says how it compares', () => {
      expect(end({ best: 1003 }, { seized: 0 }).window.lines[1]).toBe('Your best score so far. It was 1,003.');
      expect(end({ best: 2000 }, {}).window.lines[1]).toBe('Your best score is 2,000.');
      expect(end({}, { seized: 90 }).score).toBe(0);
      expect(start(7).view.score).toBeNull();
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
        if (v.window) v = choose(v.window.choices.find(c => ['fight', 'card', 'leave', 'chase'].includes(c.id)).id);
        if (v.duel) v = finish(i % 2 === 0, 10);
        seen.push([v.time, v.player.x, v.you.gold, v.you.binder]);
      }
      return seen;
    };
    expect(play()).toEqual(play());
  });
});

describe('@overworld What the player can change on the way', () => {
  const read = json => JSON.parse(json);
  const begin = (setup = {}) => start(7, setup);
  const rules = id => { campaign.open('rules'); campaign.choose(id); return read(campaign.choose('leave')); };

  it('calls the player by their name', () => {
    expect(begin({ name: '  Tala  ' }).view.you.name).toBe('Tala');
    expect(campaign.current().chronicle[0].text).toBe('Tala enters Shandalar.');
    begin();
    expect(campaign.current().chronicle[0].text).toBe('You enter Shandalar.');
  });

  it('eats only while food is on', () => {
    begin();
    const run = campaign.current();
    const walk = () => {
      const before = run.you.rations;
      for (let i = 0; i < 40; i++) {
        campaign.world.current().enemies = [];
        run.page = null;
        campaign.pass(30, JSON.stringify({ dx: i % 2 ? 1 : -1, dy: 0 }));
      }
      return before - run.you.rations;
    };
    rules('food');
    expect(walk()).toBe(0);
    rules('food');
    expect(walk()).toBeGreaterThan(0);
  });

  it('plays the next duel by the new rules', () => {
    begin();
    rules('ante');
    const met = meet();
    expect(met.window.kind).toBe('encounter');
    expect(met.window.cards.length).toBe(2);
    expect(read(campaign.choose('fight')).duel).toMatchObject({ ruleset: 'CLASSIC', ante: true });
  });

  it('says who a duel is against, for the figure on the table', () => {
    begin();
    campaign.current().page = ['encounter', { deck: 'BLACK_REANIMATOR', name: "Mortis's Shade", life: 9 }, ['road', 'B'], null];
    expect(choose('fight').duel).toMatchObject({ opponent: 'BLACK_REANIMATOR', foe: "Mortis's Shade" });
  });

  it('says what land a duel is fought on', () => {
    begin();
    const run = campaign.current();
    const fieldFor = foe => { run.page = ['encounter', { deck: 'RED_BURN', name: 'Foe', life: 9, ...foe }, ['road', 'R'], null]; return choose('fight').duel; };
    const { player, tiles } = world();
    expect(fieldFor({}).field).toBe(tiles[Math.floor(player.y)][Math.floor(player.x)].terrain.id);
    run.duel = null;
    expect(fieldFor({ mod: { name: 'Inferno' }, color: 'R' })).toMatchObject({ field: 'CASTLE', fieldColor: 'R' });
    run.duel = null;
    const cave = tiles.flat().find(t => t.structure === 'DUNGEON');
    run.page = ['dungeon', cave];
    choose('enter');
    expect(fieldFor({}).field).toBe('DUNGEON');
  });

  it('keeps ante cards off the shelves once nothing is at stake', () => {
    begin({ ante: true });
    const town = campaign.world.current().tiles.flat().find(t => t.structure === 'TOWN' && !t.manaLink);
    town.townData.stock = [CARDS.get('contract_from_below'), CARDS.get('serra_angel')];
    const shown = () => { campaign.current().page = ['shop', town]; return pass(0).window.cards.filter(c => c.id !== 'amulet').map(c => c.card); };
    expect(shown()).toContain('contract_from_below');
    campaign.current().page = null;
    rules('ante');
    expect(shown()).toEqual(['serra_angel', 'forest']);
  });

  it('keeps the rules and the cards of an old campaign that played by other rules', () => {
    begin();
    const old = JSON.parse(campaign.save());
    delete old.state.run.cards;
    old.state.run.ruleset = 'MODERN';
    old.state.run.deck.push('lava_axe');
    old.state.run.binder.push('phantom_warrior');
    campaign = createCampaign();
    campaign.resume(JSON.stringify(old));
    expect(read(campaign.open('rules')).window.lines[0]).toBe('You play with the Classic cards. Unspent mana is just lost. Each mulligan costs a card. 10 poison counters lose the duel.');
    campaign.choose('leave');
    meet();
    const { duel } = read(campaign.choose('fight'));
    expect(duel.ruleset).toBe('MODERN');
    expect(duel.playerDeck).toContain('lava_axe');
    expect(campaign.current().binder).toContain('phantom_warrior');
  });

  it('goes on with a save from before any of this', () => {
    begin();
    const old = JSON.parse(campaign.save());
    for (const key of ['name', 'food', 'cards', 'ruleset']) delete old.state.run[key];
    const { view } = read(campaign.resume(JSON.stringify(old)));
    expect(view.you.name).toBe('');
    expect(campaign.current()).toMatchObject({ food: true, cards: 'CLASSIC', ruleset: 'CLASSIC' });
  });

  it('keeps every change in the save', () => {
    begin({ name: 'Tala' });
    ['food', 'ante'].forEach(rules);
    const text = campaign.save();
    campaign = createCampaign();
    campaign.resume(text);
    expect(campaign.current()).toMatchObject({ name: 'Tala', food: false, ante: true, cards: 'CLASSIC' });
  });
});
