/**
 * @module-tag engine
 * @module-tag overworld
 */
// Towns, castles, ruins, dungeons and what threatens them, against docs/SYSTEMS.md, Sections 22 to 27 and 34.

import { beforeEach, describe, expect, it } from 'vitest';
import { createCampaign } from '../campaign.js';
import { MARKET, RESTOCK, BETS, EVENT, QUESTS, cardPrice, sellPrice, specialtyOf } from '../campaignPlaces.js';
import { CARD_DB } from '../../data/cards.js';
import { ATTACK, FOOD, TRUCE } from '../campaignThreats.js';
import { CARDS, poolFor } from '../cardPool.js';
import { deckFaces } from '../duelView.js';
import { GUESTS } from '../townFolk.js';

let campaign;
beforeEach(() => { campaign = createCampaign(); start(7); });

const start = (seed, setup = {}) => JSON.parse(campaign.start(JSON.stringify({ seed, ...setup })));
const pass = (slices, input = {}) => JSON.parse(campaign.pass(slices, JSON.stringify(input)));
const choose = id => JSON.parse(campaign.choose(id));
const open = id => JSON.parse(campaign.open(id));
const finish = (won, life = 9) => JSON.parse(campaign.finishDuel(JSON.stringify({ won, life })));
const world = () => campaign.world.current();
const run = () => campaign.current();
const of = kind => world().tiles.flat().filter(t => t.structure === kind);
const ids = window => window.choices.map(c => c.id);
const news = view => view.news.map(n => n.text).join(' ');

/** Stands the player on this place and lets them arrive. Nobody else is about, and nothing special is going on in a town. */
function visit(tile, quiet = true) {
  world().enemies = [];
  // What is going on in a town would get in the way of what most of these are about.
  if (quiet && tile.townData) tile.townData.settled = 1e9;
  campaign.world.jump(tile);
  world().visited = null;
  return pass(1);
}
/** Closes whatever is open first. */
function visitAgain(tile) {
  run().page = null;
  return visit(tile);
}
const town = (over = {}) => {
  const tile = of('TOWN').find(t => !t.manaLink);
  Object.assign(tile.townData, over);
  return tile;
};
/** Stands still until this is true of a view, at most this many seconds. */
function wait(test, seconds) {
  for (let i = 0; i < seconds * 3; i++) {
    world().enemies = [];
    const view = pass(10);
    if (test(view)) return view;
  }
  throw new Error('It never happened.');
}

describe('@engine @overworld Campaign places', () => {
  describe('a town', () => {
    it('stops the clock, and lets it go on after leaving', () => {
      const view = visit(town());
      expect(view.window.kind).toBe('town');
      expect(pass(30).time).toBe(view.time);
      expect(choose('leave').window).toBeNull();
      expect(pass(30).time).toBeGreaterThan(view.time);
    });

    it('sells its cards for the web price', () => {
      const tile = town();
      visit(tile);
      run().you.gold = 1000;
      const { window } = choose('shop');
      expect(window.cards).toHaveLength(tile.townData.stock.length + 2); // And a basic land, and the card for amulets.
      const i = tile.townData.stock.findIndex(c => c.color !== specialtyOf(tile));
      const card = tile.townData.stock[i];
      expect(window.cards[i]).toMatchObject({ card: card.id, off: false, label: `${cardPrice(card)} gold` });
      const after = choose(`buy${i}`);
      expect(after.you).toMatchObject({ gold: 1000 - cardPrice(card), binder: 1 });
      expect(after.window.kind).toBe('shop');
      run().you.gold = 0;
      expect(() => choose('buy0')).toThrow('can be chosen');
    });

    it('sells each card once until it restocks, but basic lands for ever', () => {
      const tile = town();
      visit(tile);
      run().you.gold = 1e6;
      const { window } = choose('shop');
      const land = window.cards.findIndex(c => CARDS.get(c.card).produces);
      choose(`buy${land}`);
      expect(choose(`buy${land}`).you.binder).toBe(2);
      expect(choose('buy0').window.cards[0]).toMatchObject({ off: true, label: 'Sold out' });
      world().time += RESTOCK;
      choose('back');
      expect(choose('shop').window.cards[0]).toMatchObject({ off: false });
    });

    it('has a black market with rares of its own, at three times the price', () => {
      const tile = town({ hasBlackMarket: true });
      visit(tile);
      const { window } = choose('market');
      expect(window.cards).toHaveLength(MARKET.cards);
      const rares = window.cards.map(c => CARDS.get(c.card));
      expect(rares.every(c => c.rarity === 'R' && !tile.townData.stock.includes(c))).toBe(true);
      expect(window.cards[0].label).toBe(`${cardPrice(rares[0]) * MARKET.price} gold`);
    });

    it('buys only cards outside the deck, one at a time', () => {
      visit(of('TOWN').find(t => !t.manaLink && specialtyOf(t) !== 'R'));
      run().binder = ['lightning_bolt', 'lightning_bolt'];
      expect(choose('sell').window.cards).toEqual([expect.objectContaining({
        id: 'lightning_bolt', copies: 2, about: expect.objectContaining({ name: 'Lightning Bolt', colors: 'R', kind: 'instant', cost: 1 }) })]);
      expect(choose('lightning_bolt').you).toMatchObject({ gold: 40 + sellPrice(CARDS.get('lightning_bolt')), binder: 1 });
      expect(run().binder).toEqual(['lightning_bolt']);
    });

    it('trades commons and uncommons up, those the player picks', () => {
      visit(town());
      expect(choose('shop').window.choices.find(c => c.id === 'commons').off).toBe(true);
      const commons = poolFor(false).filter(c => c.rarity === 'C').slice(0, 4).map(c => c.id);
      run().binder = ['forest', ...commons];
      choose('commons');
      for (const id of [commons[0], commons[1], commons[2]]) choose(`in:${id}`);
      choose(`out:${commons[1]}`);
      expect(() => choose('trade')).toThrow('can be chosen');
      const { window } = choose(`in:${commons[3]}`);
      expect(window.cards.map(c => c.id)).not.toContain('in:forest');
      expect(window.cards.find(c => c.id === `in:${commons[1]}`).off).toBe(true);
      expect(choose('trade').window.kind).toBe('shop');
      expect(run().binder).toHaveLength(3);
      expect(run().binder.slice(0, 2)).toEqual(['forest', commons[1]]);
      expect(CARDS.get(run().binder[2]).rarity).toBe('U');
    });

    it('heals for 3 gold a life, half as much again under a mage', () => {
      const tile = town();
      visit(tile);
      choose('inn');
      Object.assign(run().you, { life: 11, gold: 100 });
      expect(choose('rest').you).toMatchObject({ life: 20, gold: 73 });
      run().you.life = 11;
      choose('back');
      choose('leave');
      tile.manaLink = 'U';
      visit(tile);
      choose('inn');
      expect(choose('rest').you).toMatchObject({ life: 20, gold: 73 - 41 });
    });

    it.each([['PLAINS', 'W'], ['ISLAND', 'U'], ['SWAMP', 'B'], ['MOUNTAIN', 'R'], ['FOREST', 'G']])('in the %s deals in its own color', (land, color) => {
      const tile = town();
      tile.terrain = { ...tile.terrain, id: land };
      expect(specialtyOf(tile)).toBe(color);
      const own = poolFor(false).filter(c => c.color === color);
      const other = poolFor(false).find(c => c.color.length > 1 && c.color.includes(color)) ?? poolFor(false).find(c => c.color !== color);
      tile.townData.stock = [...own, other];
      visit(tile);
      run().you.gold = 1e6;
      const { window } = choose('shop');
      expect(window.cards.map(c => c.label)).toEqual([...own.map(c => `${Math.round(cardPrice(c) * 0.8)} gold`), `${cardPrice(other)} gold`, '8 gold', `3 ${{ W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' }[color]} amulets`]);
      expect(CARDS.get(window.cards.at(-2).card).produces).toEqual([color]);
      expect(choose('buy0').you.gold).toBe(1e6 - Math.round(cardPrice(own[0]) * 0.8));
      choose('back');
      run().binder = [...own, other].map(c => c.id);
      const paid = new Map(choose('sell').window.cards.map(c => [c.id, parseInt(c.label, 10)]));
      expect(paid.get(other.id)).toBe(sellPrice(other));
      for (const card of own) {
        expect(paid.get(card.id)).toBe(Math.max(1, Math.round(cardPrice(card) * 0.48)));
        // Nobody gets rich by carrying a card across the shop.
        expect(paid.get(card.id)).toBeLessThan(Math.round(cardPrice(card) * 0.8));
      }
      const { gold } = run().you;
      expect(choose(own[0].id).you.gold).toBe(gold + paid.get(own[0].id));
    });

    describe('at the inn', () => {
      const night = (tile = town()) => {
        visit(tile);
        choose('inn');
        Object.assign(run().you, { life: 11, gold: 100 });
        return choose('rest');
      };

      it('tells whoever stays the night one new thing', () => {
        const heard = { place: 0, mage: 0 };
        for (let seed = 1; seed <= 40; seed++) {
          start(seed);
          const before = new Set(world().opened);
          const view = night();
          const told = view.window.lines[0];
          const shown = view.found.filter(p => ['TOWN', 'RUIN', 'CASTLE'].includes(p.kind));
          if (/on your map now/.test(told)) {
            heard.place++;
            const place = shown.at(-1);
            const tile = world().tiles[place.y][place.x];
            expect(before.has(tile)).toBe(false);
            expect(world().opened.has(tile)).toBe(true);
            expect(told.toLowerCase()).toContain(place.name.toLowerCase());
          } else {
            heard.mage++;
            expect(told).toMatch(/(Delenia|Xylos|Mortis|Karag|Sylvara) is arming.* about \d+ seconds/);
          }
          expect(view.found.some(p => p.kind === 'DUNGEON')).toBe(false);
        }
        expect(heard.place).toBeGreaterThan(heard.mage);
        expect(heard.mage).toBeGreaterThan(0);
      });

      it('names the mage whose turn comes first', () => {
        for (const row of world().tiles) for (const t of row) if (t.structure) world().opened.add(t);
        const told = night().window.lines[0];
        const [, seconds] = told.match(/about (\d+) seconds/);
        const from = world().time;
        choose('back');
        choose('leave');
        const next = campaign.save && JSON.parse(campaign.save()).state.threats.rolls;
        const first = Object.keys(next).reduce((a, b) => (next[b] < next[a] ? b : a));
        expect(told).toContain({ W: 'Delenia', U: 'Xylos', B: 'Mortis', R: 'Karag', G: 'Sylvara' }[first]);
        expect(Math.abs(next[first] - seconds)).toBeLessThanOrEqual(10);
        expect(from).toBe(world().time);
      });

      it('has nothing to tell those who are rested', () => {
        visit(town());
        expect(choose('inn').window.choices.find(c => c.id === 'rest')).toMatchObject({ off: true, label: 'You are rested' });
      });

      describe('with a guest', () => {
        const sit = (who = 1, tile = town({ guest: { who } })) => {
          const { window } = visit(tile);
          expect(window.choices.find(c => c.id === 'inn').label).toBe('Inn, a guest wants to play');
          choose('inn');
          return { tile, view: choose('guest') };
        };

        it.each([[true, 1], [false, -1]])('plays once for the bet, and gives the life back (won: %s)', (won, sign) => {
          const { tile } = sit();
          Object.assign(run().you, { life: 4, gold: 35 });
          const { duel } = choose('bet20');
          expect(duel).toMatchObject({ field: 'INN', foe: 'Huntress', opponent: 'FOREST_SPIDER', life: run().you.maxLife, ante: false });
          const after = finish(won, won ? 13 : 0);
          expect(after.you).toMatchObject({ life: 4, gold: 35 + sign * 20 });
          expect(after.window.kind).toBe('inn');
          expect(ids(after.window)).toEqual(['rest', 'back']);
          expect(tile.townData.guest).toBeNull();
          expect(choose('back').window.choices.find(c => c.id === 'inn').label).toBe('Inn');
          // Not after coming back to the game either.
          expect(JSON.parse(campaign.resume(campaign.save())).view.window.choices.find(c => c.id === 'inn').label).toBe('Inn');
        });

        it('takes only bets the player can pay', () => {
          sit();
          run().you.gold = 25;
          expect(BETS).toEqual([10, 20, 30]);
          expect(() => choose('bet30')).toThrow('can be chosen');
          expect(choose('back').window.kind).toBe('inn');
        });

        it('changes nothing if the duel breaks down', () => {
          const { tile } = sit();
          choose('bet10');
          const { you } = JSON.parse(campaign.finishDuel(JSON.stringify({ won: null, life: 0 })));
          expect(you).toMatchObject({ life: 20, gold: 40 });
          expect(tile.townData.guest).toEqual({ who: 1 });
        });

        it('never plays for ante', () => {
          start(7, { ante: true });
          const { view } = sit();
          expect(view.window.cards ?? []).toEqual([]);
          expect(choose('bet10').duel.ante).toBe(false);
        });

        it('waits in every town, the same one after loading, also in an older save', () => {
          const who = () => of('TOWN').map(t => t.townData.guest.who);
          const all = who();
          expect(all.every(i => GUESTS[i])).toBe(true);
          expect(new Set(all).size).toBeGreaterThan(3);
          campaign.resume(campaign.save());
          expect(who()).toEqual(all);
          for (const t of of('TOWN')) delete t.townData.guest;
          campaign.resume(campaign.save());
          expect(who().every(i => GUESTS[i])).toBe(true);
        });
      });
    });

    describe('has something going on', () => {
      /** Comes to a town in which this happens. */
      function find(kind) {
        for (let seed = 1; seed < 200; seed++) {
          start(seed);
          const tile = town();
          const view = visit(tile, false);
          if (tile.townData.event?.kind === kind) return { tile, view };
        }
        throw new Error('It never happened.');
      }

      it('about one time in five, and each kind about as often', () => {
        const seen = {};
        const visits = 1500;
        const [tile] = [town()];
        for (let i = 0; i < visits; i++) {
          run().you.gold = 40;
          run().page = null;
          world().time += EVENT.lasts;
          visit(tile, false);
          const kind = tile.townData.event?.kind ?? 'nothing';
          seen[kind] = (seen[kind] ?? 0) + 1;
        }
        expect((visits - seen.nothing) / visits).toBeGreaterThan(0.16);
        expect((visits - seen.nothing) / visits).toBeLessThan(0.24);
        for (const kind of ['market', 'feast', 'thief']) expect(seen[kind]).toBeGreaterThan(visits * 0.045);
      });

      it('that is the same for whoever comes right back', () => {
        const { tile } = find('feast');
        for (let i = 0; i < 30; i++) {
          run().page = null;
          visit(tile, false);
          expect(tile.townData.event).toEqual({ kind: 'feast' });
        }
        const quiet = of('TOWN').find(t => t !== tile && !t.manaLink);
        quiet.townData.settled = world().time + 5;
        for (let i = 0; i < 30; i++) {
          run().page = null;
          visit(quiet, false);
          expect(quiet.townData.event).toBeUndefined();
        }
      });

      it('on market day: two more cards in the shop', () => {
        const { tile, view } = find('market');
        expect(view.window).toMatchObject({ kind: 'town', town: { event: 'market' } });
        expect(view.window.lines.join(' ')).toContain('market day');
        run().you.gold = 1000;
        const { cards } = choose('shop').window;
        expect(cards).toHaveLength(tile.townData.stock.length + EVENT.cards + 2 + (tile.townData.mixed ? 1 : 0));
        choose(cards.at(-2).id);
        expect(run().binder).toEqual([tile.townData.event.cards[1].id]);
        const again = JSON.parse(campaign.resume(campaign.save())).view.window.cards;
        expect(again.map(c => c.card)).toEqual(cards.map(c => c.card));
      });

      it('on a feast: a night for nothing', () => {
        find('feast');
        Object.assign(run().you, { life: 3, gold: 0 });
        expect(choose('inn').window.choices[0]).toMatchObject({ label: 'Rest, free tonight', off: false });
        expect(choose('rest').you).toMatchObject({ life: 20, gold: 0 });
      });

      it.each([[true, 40], [false, 25]])('when a thief comes: a duel for 15 gold (won: %s)', (won, gold) => {
        const { tile, view } = find('thief');
        expect(view).toMatchObject({ you: { gold: 25 }, window: { kind: 'thief' } });
        expect(ids(view.window)).toEqual(['chase', 'forget']);
        expect(choose('chase').duel).toMatchObject({ foe: 'Cutpurse', life: 20, ante: false });
        const after = finish(won, 12);
        expect(after.you).toMatchObject({ gold, life: won ? 12 : 10 });
        expect(after.window.kind).toBe('town');
        expect(tile.townData.event).toBeNull();
      });

      it('and a thief can be let go', () => {
        const { tile } = find('thief');
        const after = choose('forget');
        expect(after).toMatchObject({ you: { gold: 25 }, window: { kind: 'town' } });
        run().page = null;
        expect(visit(tile, false)).toMatchObject({ you: { gold: 25 }, window: { kind: 'town' } });
      });

      it('but no thief for those with nothing to steal, and nothing at all under a mage', () => {
        const tile = town();
        for (let i = 0; i < 300; i++) {
          run().page = null;
          run().you.gold = EVENT.stolen - 1;
          world().time += EVENT.lasts;
          visit(tile, false);
          expect(tile.townData.event?.kind).not.toBe('thief');
        }
        tile.townData.event = { kind: 'feast' };
        tile.manaLink = 'U';
        run().page = null;
        const { window } = visit(tile, false);
        expect(window.town.event).toBeUndefined();
        run().you.life = 11;
        expect(choose('inn').window.choices[0].label).toBe('Rest, 41 gold');
      });
    });

    it('has a sage who knows dungeons and World Magics', () => {
      const tile = town({ hasSage: true });
      visit(tile);
      run().you.gold = 200;
      choose('sage');
      choose('clue');
      expect(of('DUNGEON').filter(t => t.dungeonData.clued)).toHaveLength(1);
      expect(choose('magic').you.gold).toBe(25);
      expect(run().magics).toHaveLength(1);
      run().relics.push('stone');
      choose('back');
      choose('leave');
      visit(tile);
      choose('sage');
      expect(choose('clue').you.gold).toBe(25);
      expect(choose('clue').you.gold).toBe(0);
    });

    it('trades gems', () => {
      run().you.gems = 10;
      visit(town());
      choose('gems');
      expect(choose('rare').you).toMatchObject({ gems: 7, binder: 1 });
      expect(choose('life').you).toMatchObject({ gems: 2, life: 25, maxLife: 25 });
      run().you.life = 3;
      expect(choose('heal').you).toMatchObject({ gems: 0, life: 25 });
    });

    it('gives one quest at a time and pays at any guild hall', () => {
      const tile = town({ offer: QUESTS[0], errand: undefined });
      visit(tile);
      choose('guild');
      expect(choose('accept').task).toBe('Trial by Combat, 0 of 3');
      choose('back');
      choose('leave');
      for (let i = 0; i < 3; i++) { run().duel = {}; run().outcome = ['callOff', tile]; finish(true); }
      const other = of('TOWN').find(t => t !== tile && !t.manaLink);
      Object.assign(other.townData, { offer: undefined, errand: undefined });
      visit(other);
      choose('guild');
      expect(choose('claim')).toMatchObject({ task: null, you: { gold: 90 } });
    });

    it.each(QUESTS.map(q => [q.title, q]))('pays for %s once in each guild hall', (title, quest) => {
      const [tile, other] = of('TOWN').filter(t => !t.manaLink);
      for (const t of [tile, other]) Object.assign(t.townData, { offer: quest, errand: undefined });
      visit(tile);
      choose('guild');
      choose('accept');
      run().quest.count = quest.condition.target;
      visitAgain(other);
      choose('guild');
      const { window } = choose('claim');
      // This one didn't give it, so it has the same work to offer.
      expect(ids(window)).toEqual(['accept', 'back']);
      expect(ids(visitAgain(tile).window)).not.toContain('guild');
    });

    it('offers a quest again that was given up', () => {
      visit(town({ offer: QUESTS[0], errand: undefined }));
      choose('guild');
      choose('accept');
      expect(ids(choose('abandon').window)).toEqual(['accept', 'back']);
    });

    it('brings an older save up to the rules of today', () => {
      const old = { title: 'Chart the Wilds', desc: 'See 5 new tiles.', gold: 40, condition: { type: 'tiles_revealed', target: 5 } };
      const tile = town({ offer: old, errand: undefined });
      run().quest = { ...old, count: 2 };
      const again = () => JSON.parse(campaign.resume(campaign.save())).view.task;
      expect(again()).toBe('Chart the Wilds, 2 of 60');
      // What was already earned is still paid, and then that hall is out of work.
      run().quest = { ...old, count: 5 };
      expect(again()).toBe('Chart the Wilds, 5 of 5');
      const same = of('TOWN').find(t => t.townData.name === tile.townData.name);
      expect(same.townData.offer).toEqual(QUESTS[2]);
      visit(same);
      choose('guild');
      expect(choose('claim').you.gold).toBe(80);
      expect(same.townData.offer).toBeNull();
    });

    describe('shows the way', () => {
      it('to where a delivery goes, before and after taking it', () => {
        const [from, to] = of('TOWN').filter(t => !t.manaLink);
        from.townData.errand = { item: 'a letter', desc: 'Bring it.', destTownName: to.townData.name, rewardType: 'gold', rewardGold: 80 };
        visit(from);
        expect(choose('guild').window.lines.join(' ')).toMatch(new RegExp(`${to.townData.name} is \\d+ tiles? to the (north|south|east|west)`));
        expect(choose('deliver').target).toMatchObject({ kind: 'TOWN', name: to.townData.name, x: to.x, y: to.y });
      });

      it('to the nearest dungeon the player knows', () => {
        run().quest = { ...QUESTS[1], count: 0 };
        const lost = pass(1);
        expect(lost.target).toBeNull();
        expect(lost.task).toContain('no dungeon yet');
        const { player } = world();
        const near = of('DUNGEON').sort((a, b) => Math.hypot(a.x + 0.5 - player.x, a.y + 0.5 - player.y) - Math.hypot(b.x + 0.5 - player.x, b.y + 0.5 - player.y));
        for (const t of near) t.dungeonData.clued = true;
        expect(pass(1)).toMatchObject({ target: { x: near[0].x, y: near[0].y }, task: 'Into the Dark, 0 of 1' });
        run().quest.count = 1;
        expect(pass(1).target).toBeNull();
      });

      it('to a castle whose mage still stands', () => {
        run().quest = { ...QUESTS[4], count: 0 };
        const [fallen, standing] = of('CASTLE').sort((a, b) => world().opened.has(b) - world().opened.has(a));
        campaign.world.chart(fallen);
        expect(pass(1).target).toMatchObject({ x: fallen.x, y: fallen.y });
        fallen.castleData.defeated = true;
        expect(pass(1).task).toContain('no castle yet');
        campaign.world.chart(standing);
        expect(pass(1).target).toMatchObject({ x: standing.x, y: standing.y });
      });

      it('to nowhere when the quest can be done anywhere', () => {
        run().quest = { ...QUESTS[0], count: 0 };
        expect(pass(1)).toMatchObject({ target: null, task: 'Trial by Combat, 0 of 3' });
      });
    });

    it('takes a delivery on arrival', () => {
      const [from, to] = of('TOWN').filter(t => !t.manaLink);
      from.townData.errand = { item: 'a letter', desc: 'Bring it.', destTownName: to.townData.name, rewardType: 'gold', rewardGold: 80 };
      visit(from);
      choose('guild');
      choose('deliver');
      choose('back');
      choose('leave');
      expect(news(visit(to))).toContain('You deliver a letter');
      expect(run()).toMatchObject({ delivery: null, you: { gold: 120 } });
    });

    it('pays a favor where the map maker would strengthen a mage', () => {
      const paid = new Set();
      for (let seed = 1; seed < 30; seed++) {
        start(seed);
        for (const { townData: { quest, errand } } of of('TOWN')) {
          if (!errand) continue;
          if (quest.rewardType === 'manalink') paid.add(errand.rewardType);
          else expect(errand.rewardType).toBe(quest.rewardType);
          expect(Boolean(errand.card)).toBe(quest.rewardType === 'card');
        }
      }
      expect([...paid].sort()).toEqual(['hold', 'life', 'truce']);
    });

    describe('can pay with', () => {
      /** Takes the delivery in one town and brings it to another. */
      function bring(rewardType, card) {
        const [from, to] = of('TOWN').filter(t => !t.manaLink);
        from.townData.errand = { item: 'a letter', desc: 'Bring it.', destTownName: to.townData.name, rewardType, rewardGold: 0, card };
        visit(from);
        const { lines } = choose('guild').window;
        choose('deliver');
        choose('back');
        choose('leave');
        return { promise: lines.join(' '), view: visit(to) };
      }
      function hold(color, count) {
        const towns = of('TOWN').filter(t => !t.manaLink).slice(-count);
        for (const t of towns) { t.manaLink = color; t.townData.conquered = true; }
        run().links[color] += count;
        return towns;
      }

      it('the card the guild hall named', () => {
        const { promise, view } = bring('card', 'lightning_bolt');
        expect(promise).toContain('Pays Lightning Bolt.');
        expect(run().binder).toEqual(['lightning_bolt']);
        expect(news(view)).toContain('Lightning Bolt joins your collection.');
      });

      it('a permanent life', () => {
        const { life, maxLife } = run().you;
        const { promise, view } = bring('life');
        expect(promise).toContain('Pays 1 permanent life.');
        // And 1 more for the link to the town that sent it.
        expect(view.you).toMatchObject({ life: life + 2, maxLife: maxLife + 2 });
      });

      it('a town of the mage closest to winning', () => {
        const [safe] = hold('U', 1);
        const lost = hold('R', 2);
        const { promise, view } = bring('hold');
        expect(promise).toContain('Pays a town freed from a mage.');
        expect(run().links).toMatchObject({ U: 1, R: 1 });
        expect(lost.filter(t => !t.manaLink && !t.townData.conquered)).toHaveLength(1);
        expect(safe.manaLink).toBe('U');
        expect(news(view)).toContain('is free of Karag');
      });

      it('a town of a living mage before one a defeated mage still holds', () => {
        hold('R', 2);
        const [town] = hold('U', 1);
        run().defeated.push('R');
        bring('hold');
        expect(town.manaLink).toBeNull();
        expect(run().links.R).toBe(2);
      });

      it('a life when no mage holds a town', () => {
        const { maxLife } = run().you;
        expect(bring('hold').view.you.maxLife).toBe(maxLife + 2);
      });

      it('time without new attacks', () => {
        expect(bring('truce').promise).toContain('Pays 2 minutes without new attacks on towns.');
        choose('leave');
        const until = world().time + TRUCE;
        expect(wait(v => v.attacks.length, 500).time).toBeGreaterThan(until);
      });
    });
  });

  describe('the mages', () => {
    const attacked = () => {
      const view = wait(v => v.attacks.length, 400);
      return { view, tile: world().tiles[view.attacks[0].y][view.attacks[0].x] };
    };

    it('take a town nobody defends', () => {
      const { view, tile } = attacked();
      const { color } = view.attacks[0];
      expect(view.attacks[0].left).toBeLessThanOrEqual(ATTACK.respond);
      const after = wait(v => !v.attacks.some(a => a.id === view.attacks[0].id), ATTACK.respond + 1);
      expect(after.found).toContainEqual(expect.objectContaining({ x: tile.x, y: tile.y, held: color }));
      expect(tile).toMatchObject({ manaLink: color, townData: { conquered: true } });
      expect(after.mages.find(m => m.color === color).links).toBe(1);
      expect(ids(visit(tile).window)).toEqual(['liberate', 'deck', 'leave']);
      // The deck opened in a town leads back there.
      expect(choose('deck').window.kind).toBe('deck');
      expect(choose('leave').window.kind).toBe('conquered');
      run().lairs = Array(5).fill('a'); // Or the minion would still be a weak one.
      expect(ids(choose('liberate').window)).toEqual(['fight']);
      expect([15, 16, 17]).toContain(choose('fight').duel.opponentLife); // Levels 5 to 7.
      expect(finish(true).mages.find(m => m.color === color).links).toBe(0);
      expect(tile).toMatchObject({ manaLink: null, townData: { conquered: false } });
      expect(visit(tile).window.kind).toBe('town');
    });

    it('are turned away by a player who gets there and wins', () => {
      const { tile } = attacked();
      expect(visit(tile).window.kind).toBe('encounter');
      choose('fight');
      const after = finish(true);
      expect(after.attacks).toEqual([]);
      expect(after.window.kind).toBe('town');
      expect(tile.manaLink).toBeFalsy();
      expect(run().saved).toBe(1);
    });

    it('hold the town after beating the player there, until they win it back', () => {
      const { tile } = attacked();
      visit(tile);
      choose('fight');
      finish(false, 0);
      expect(tile).toMatchObject({ manaLink: expect.any(String), townData: { conquered: false } });
      expect(run().you.life).toBe(Math.ceil(run().you.maxLife / 2));
      expect(visit(tile).window.choices[0].id).toBe('reclaim');
      choose('reclaim');
      choose('fight');
      finish(true);
      expect(tile.manaLink).toBeNull();
    });

    it('win with three towns, five against the Ward', () => {
      run().links.B = 2;
      expect(pass(1).over).toBeNull();
      run().links.B = 3;
      run().relics.push('ward');
      expect(pass(1).over).toBeNull();
      run().relics = [];
      const view = pass(1);
      expect(view).toMatchObject({ over: 'lost', window: { kind: 'over' }, menu: [] });
      expect(choose('leave')).toMatchObject({ window: null, over: 'lost' });
      expect(pass(30).time).toBe(view.time);
    });

    it('win by holding most towns', () => {
      of('TOWN').forEach(t => { t.townData.conquered = true; });
      expect(pass(1).over).toBe('lost');
    });
  });

  describe('a castle', () => {
    const castle = color => of('CASTLE').find(t => t.castleData.color === color);

    it('costs a hard duel and gives a relic', () => {
      const tile = castle('B');
      expect(visit(tile).window.kind).toBe('castle');
      expect(ids(choose('challenge').window)).toEqual(['fight']);
      const { duel } = choose('fight');
      expect(duel).toMatchObject({ opponentLife: 17, castleMod: { name: "Death's Embrace" } });
      expect(duel.opponent).toMatch(/^BOSS_/);
      const after = finish(true, 6);
      expect(after.you).toMatchObject({ life: 11, maxLife: 25 });
      expect(after.mages.find(m => m.color === 'B').defeated).toBe(true);
      choose('leave');
      expect(visit(tile).window).toBeNull();
    });

    it("gives Mage's Focus for Karag, which adds a card to the next duel's opening hand", () => {
      visit(castle('R'));
      choose('challenge');
      expect(choose('fight').duel.handBonus).toBe(0);
      finish(true);
      choose('leave');
      visit(castle('W'));
      expect(choose('challenge').window.lines).toContain('Holy Ground. Your creatures lose landwalk.');
      expect(choose('fight').duel).toMatchObject({ handBonus: 1, castleMod: { name: 'Holy Ground' } });
    });

    it('stays when the player loses', () => {
      visit(castle('R'));
      choose('challenge');
      choose('fight');
      expect(finish(false, 0)).toMatchObject({ window: null, you: { life: 10 } });
      expect(visit(castle('R')).window.kind).toBe('castle');
    });

    it('makes the next mage stronger, and the last one brings Arzakon', () => {
      const lives = ['W', 'U', 'B', 'R', 'G'].map(color => {
        visit(castle(color));
        choose('challenge');
        const { duel } = choose('fight');
        finish(true, 20);
        choose(color === 'G' ? 'arzakon' : 'leave');
        return duel.opponentLife;
      });
      expect(lives).toEqual([...lives].sort((a, b) => a - b));
      expect(new Set(lives).size).toBe(5);
      choose('leave');
      expect(open('arzakon').window.kind).toBe('arzakon');
      choose('challenge');
      expect(choose('fight').duel).toMatchObject({ opponent: 'FIVE_COLOR_BOMB', life: 20 });
      expect(finish(true)).toMatchObject({ over: 'won', window: { title: 'Shandalar is free' } });
    });
  });

  it('guards some ruins, and empties them once', () => {
    const tile = of('RUIN')[0];
    tile.ruinData.hasGuardian = true;
    expect(ids(visit(tile).window)).toEqual(['guardian', 'leave']);
    choose('guardian');
    choose('fight');
    expect(ids(finish(true).window)).toEqual(['search', 'leave']);
    const after = choose('search');
    expect(after.you.binder).toBe(1);
    expect(after.you.gold).toBeGreaterThanOrEqual(45);
    expect(after.found).toContainEqual(expect.objectContaining({ x: tile.x, y: tile.y, done: true }));
    expect(visit(tile).window).toBeNull();
  });

  it('has a larger land for new campaigns, with longer times and richer ruins far out', () => {
    const { width, height, places } = JSON.parse(campaign.start(JSON.stringify({ seed: 7, color: 'R', land: 'LARGE' })));
    expect([width, height]).toEqual([96, 60]);
    expect(places.filter(p => p.kind === 'TOWN').length).toBeGreaterThan(30);
    expect(campaign.world.stretch()).toBe(1.5);
    const tile = of('RUIN').find(t => campaign.world.ring(t) === 2);
    tile.ruinData.hasGuardian = false;
    expect(visit(tile).window.lines.join(' ')).toContain('this far out');
    const after = choose('search');
    expect([after.you.gems, after.you.gold >= 60]).toEqual([1, true]);
    expect(CARD_DB.find(c => c.id === run().binder[0]).rarity).toBe('R');
  });

  it('takes life from a mage for each of their creatures beaten, down to half', () => {
    const castle = () => of('CASTLE').find(t => t.castleData.color === 'R');
    const guarded = () => {
      const tile = town();
      tile.manaLink = 'R';
      run().links.R++;
      tile.townData.conquered = true;
      visitAgain(tile);
      choose('liberate');
      choose('fight');
      finish(true, 20);
    };
    const meetMage = () => {
      visitAgain(castle());
      choose('challenge');
      return choose('fight').duel.opponentLife;
    };
    const full = meetMage();
    run().duel = null;
    guarded();
    expect(meetMage()).toBe(full - 2);
    run().duel = null;
    run().beaten.R = 99;
    expect(meetMage()).toBe(Math.ceil(full / 2));
  });

  it('links a town that the player has served, for as long as no mage holds it', () => {
    const tile = town({ offer: QUESTS[0], errand: undefined });
    const { maxLife } = run().you;
    visit(tile);
    choose('guild');
    choose('accept');
    run().quest.count = run().quest.condition.target;
    visitAgain(tile);
    choose('guild');
    expect(choose('claim').you.maxLife).toBe(maxLife + 1);
    // Now a mage takes another linked town, and the link with it, until it is free again.
    run().page = null;
    const coming = wait(v => v.attacks.length, 600).attacks[0];
    const lost = of('TOWN').find(t => t.x === coming.x && t.y === coming.y);
    lost.townData.linked = true;
    run().you.maxLife++;
    const before = run().you.maxLife;
    expect(wait(() => lost.manaLink, 60).you.maxLife).toBe(before - 1);
    visitAgain(lost);
    choose(lost.townData.conquered ? 'liberate' : 'reclaim');
    choose('fight');
    expect(finish(true).you.maxLife).toBe(before);
  });

  it('sells food in towns, and slows whoever runs out', () => {
    const crossed = () => {
      run().page = null;
      const open = k => k?.terrain.id === 'PLAINS' && !k.structure && !k.road;
      const plain = world().tiles.flat().find(k => open(k) && open(world().tiles[k.y][k.x + 1]));
      campaign.world.jump(plain);
      world().enemies = [];
      const from = world().player.x;
      pass(3, { dx: 1, dy: 0 });
      return world().player.x - from;
    };
    const fed = crossed();
    run().you.rations = 0;
    expect(crossed()).toBeCloseTo(fed / 2);
    run().you.gold = 100;
    visitAgain(town());
    expect(choose('food').you).toMatchObject({ rations: FOOD.pack, gold: 100 - FOOD.gold });
  });

  it('joins the towns of a new campaign with roads that are quicker to walk', () => {
    const roads = JSON.parse(campaign.start('{"seed":7,"color":"R"}')).roads;
    expect(of('TOWN').filter(t => t.road).length).toBeGreaterThan(of('TOWN').length / 2);
    expect(roads).toHaveLength(world().tiles.flat().filter(t => t.road).length);
    const road = world().tiles.flat().find(k => k.road && !k.structure && world().tiles[k.y][k.x + 1]?.road);
    const speed = on => {
      road.road = on || undefined;
      campaign.world.jump(road);
      world().enemies = [];
      const from = world().player.x;
      pass(2, { dx: 1, dy: 0 });
      return world().player.x - from;
    };
    expect(speed(true) / speed(false)).toBeCloseTo(1.3);
  });

  it('gives a rare card for three amulets of the color of the town', () => {
    const tile = town();
    tile.terrain = { ...tile.terrain, id: 'ISLAND' };
    visit(tile);
    const offer = () => choose('shop').window.cards.find(c => c.id === 'amulet');
    const first = offer();
    expect([first.off, CARDS.get(first.card).rarity, CARDS.get(first.card).color]).toEqual([true, 'R', 'U']);
    choose('back');
    run().you.amulets = { U: 4 };
    offer();
    choose('amulet');
    expect([run().binder.at(-1), run().you.amulets.U]).toEqual([first.card, 1]);
  });

  it('keeps three decks, and leaves out of them what is no longer owned', () => {
    open('deck');
    const first = [...run().deck];
    choose('deck2');
    expect(run().deck).toEqual(first);
    const moved = first[0];
    choose(`out:${moved}`);
    choose('deck1');
    expect(run().deck.sort()).toEqual([...first].sort());
    // The card goes, and with it from every deck that has no copy to spare.
    run().deck.splice(run().deck.indexOf(moved), 1);
    choose('deck2');
    choose('deck1');
    expect(run().deck).toHaveLength(first.length - 1);
  });

  describe('on the way', () => {
    it('eats while walking, not while standing', () => {
      wait(v => v.time > FOOD.seconds + 1, 20);
      expect(run().you.rations).toBe(FOOD.start);
      const plain = world().tiles.flat().find(t => t.terrain.moveC < 99 && !t.structure);
      campaign.world.jump(plain);
      // To and fro on one tile, a slice each way.
      for (let i = 0; i < FOOD.seconds * 30 + 1; i++) { world().enemies = []; pass(1, { dx: i % 2 ? -1 : 1, dy: 0 }); }
      expect(run().you.rations).toBe(FOOD.start - 1);
    });

    it('moves cards between deck and collection, four alike at most', () => {
      const { window } = open('deck');
      const card = window.cards.find(c => c.id.startsWith('out:'));
      const size = run().deck.length;
      expect(choose(card.id).you).toMatchObject({ deck: size - 1, binder: 1 });
      expect(choose(`in:${card.card}`).you).toMatchObject({ deck: size, binder: 0 });
      run().binder = ['lightning_bolt'];
      run().deck = Array(4).fill('lightning_bolt');
      expect(() => choose('in:lightning_bolt')).toThrow('can be chosen');
      run().magics.push('tome_of_enlightenment');
      expect(choose('in:lightning_bolt').you.deck).toBe(5);
    });

    it('says what a host needs to search the deck', () => {
      run().deck = ['forest', 'city_of_brass', 'grizzly_bears', 'sol_ring', 'mishrass_factory'];
      run().binder = ['dragon_whelp', 'lightning_bolt'];
      const { cards } = open('deck').window;
      expect([...new Set(cards.map(c => c.group))]).toEqual(['Deck, 5 cards', 'Collection, 2 cards']);
      const about = Object.fromEntries(cards.map(c => [c.card, c.about]));
      expect(about.grizzly_bears).toMatchObject({ name: 'Grizzly Bears', colors: 'G', kind: 'creature', cost: 2, pile: 'deck' });
      expect(about.dragon_whelp.text).toMatch(/Creature.*Dragon.*Flying/s);
      expect(about.lightning_bolt).toMatchObject({ colors: 'R', kind: 'instant', pile: 'collection' });
      expect(about.sol_ring).toMatchObject({ colors: 'C', kind: 'artifact' });
      // A land counts for the mana it makes.
      expect([about.forest, about.city_of_brass, about.mishrass_factory].map(a => [a.kind, a.colors])).toEqual([['land', 'G'], ['land', 'WUBRG'], ['land', 'C']]);
    });

    it('uses World Magics', () => {
      run().magics.push('staff_of_thunder', 'nomads_map', 'sword_of_resistance');
      run().you.redAmulets = 1;
      const enemies = world().enemies.length;
      open('magic');
      expect(choose('staff_of_thunder').you.redAmulets).toBe(0);
      expect(world().enemies).toHaveLength(enemies - 1);
      open('magic');
      expect(() => choose('staff_of_thunder')).toThrow('can be chosen');
      expect(() => choose('sword_of_resistance')).toThrow('can be chosen');
      expect(choose('nomads_map').opened.length).toBeGreaterThan(0);
      open('magic');
      expect(() => choose('nomads_map')).toThrow('can be chosen');
      choose('leave');
      const tile = town();
      tile.manaLink = 'W';
      open('magic');
      expect(choose('sword_of_resistance').window).toMatchObject({ kind: 'town', color: 'W' });
    });
  });

  it('can show the face of every card it deals', () => {
    const faces = deckFaces(poolFor(true).map(c => c.id));
    // The ten more are the tokens some of them make, and a face-down card.
    expect(faces).toHaveLength(poolFor(true).length + 10);
    expect(faces.filter(f => ![f.power, f.toughness, f.basePower, f.baseToughness].every(Number.isInteger))).toEqual([]);
    expect(faces.find(f => f.id === 'gaea_liege').strength).toBe('*/*');
  });
});
