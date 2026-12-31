/**
 * @module-tag engine
 * @module-tag overworld
 */
// The Ascent against docs/SYSTEMS.md, Section 35.

import { beforeEach, describe, expect, it } from 'vitest';
import { COLORS } from '../../engine/MapGenerator.js';
import { ARCHETYPES } from '../../data/cards.js';
import { isCre, isLand } from '../../engine/DuelCore.js';
import { GREAT_RELICS, RELICS, SCROLLS, createAscent } from '../ascent.js';
import { LEVELS, NUMBERS, numbersAt } from '../ascentLevels.js';
import { SPECTRAL_THEMES, THEMES } from '../ascentThemes.js';
import { HEIGHT, LANDS, STEPS, WIDTH, createAct, tierAt } from '../ascentMap.js';
import { CARDS } from '../cardPool.js';
import { createDuelFlow } from '../duelFlow.js';
import { createDuelHost } from '../duelHost.js';
import { unsupportedCards } from '../cardSupport.js';
import { createSeededRandom } from '../seededRandom.js';

let ascent;
beforeEach(() => { ascent = createAscent(); });
/** Sets out without a scroll, so that only what a test brings along counts. */
function start(seed, setup = {}) {
  ascent.start(JSON.stringify({ seed, ...setup }));
  Object.assign(run(), { scrolls: [], page: null });
  return JSON.parse(ascent.resume(ascent.save())).view;
}
const travel = id => JSON.parse(ascent.travel(id));
const choose = id => JSON.parse(ascent.choose(id));
const finish = (won, life = 12) => JSON.parse(ascent.finishDuel(JSON.stringify({ won, life })));
const run = () => ascent.current();

/** Puts the player right before a stop of this kind, and goes there. */
function visit(kind) {
  const { act } = run();
  const stop = act.stops.find(s => s.kind === kind && kind !== 'shore') ?? act.stops.find(s => s.step === 2);
  if (stop.kind !== kind) { stop.kind = kind; if (kind === 'lair') stop.foe = { name: 'War Mage', deck: 'RED_BURN', tier: 1 }; else delete stop.foe; }
  const before = act.stops.find(s => s.next.includes(stop.id));
  Object.assign(run(), { at: before.id, page: null, duel: null });
  run().done.push(before.id);
  return travel(stop.id);
}

/** Answers whatever is asked, wins every duel, and returns the last view. */
function play(view, pickOf = list => list[0]) {
  const seen = [];
  for (let i = 0; i < 600 && !view.over; i++) {
    seen.push(view);
    if (view.duel) view = finish(true, view.duel.life - 3);
    // Without the mages' own relics, which would change how strong everyone is.
    else if (view.window?.kind === 'spoils') view = choose('skip');
    else if (view.window) {
      const options = [...view.window.cards ?? [], ...view.window.choices].filter(c => !c.off && !c.fixed && !['back', 'read:mist', 'read:fire'].includes(c.id));
      view = choose(pickOf(options).id);
    } else view = travel(pickOf(view.act.stops.filter(s => s.open)).id);
  }
  return { view, seen };
}

describe('@overworld The land of an act', () => {
  const acts = COLORS.flatMap(color => [0, 1, 2, 3, 4, 5].map(i => createAct(i % 5, color, createSeededRandom(i * 977 + color.charCodeAt(0)))));

  it('leads from the shore to the castle, whichever way the player takes', () => {
    for (const { stops } of acts) {
      const byId = new Map(stops.map(s => [s.id, s]));
      const reached = new Set([0]);
      for (const stop of stops) {
        for (const id of stop.next) {
          expect(byId.get(id).step).toBe(stop.step + 1);
          reached.add(id);
        }
        expect(stop.next.length > 0).toBe(stop.kind !== 'castle');
      }
      expect(reached.size).toBe(stops.length);
      expect(stops[0].next.length).toBeGreaterThan(1);
    }
  });

  it('has paths that never cross', () => {
    for (const { stops } of acts) {
      const ways = stops.filter(s => s.step >= 0 && s.step < STEPS - 1).flatMap(s => s.next.map(id => [s, stops.find(t => t.id === id)]));
      for (const [a, b] of ways) for (const [c, d] of ways) if (a.step === c.step && a.y < c.y) expect(b.y).toBeLessThanOrEqual(d.y);
    }
  });

  it('starts with a fight and ends with a camp', () => {
    for (const { stops } of acts) {
      expect(new Set(stops.filter(s => s.step === 0).map(s => s.kind))).toEqual(new Set(['fight']));
      expect(new Set(stops.filter(s => s.step === STEPS - 1).map(s => s.kind))).toEqual(new Set(['camp']));
      expect(stops.filter(s => s.step < 2).some(s => s.kind === 'lair')).toBe(false);
    }
  });

  it('keeps every stop on dry land of the mage', () => {
    for (const { color, terrain, stops } of acts) {
      expect([terrain.length, terrain[0].length]).toEqual([HEIGHT, WIDTH]);
      for (const { x, y } of stops) expect(terrain[y][x]).toBe(LANDS[color]);
    }
  });

  it('has no water across a path', () => {
    for (const { terrain, stops } of acts) {
      for (const a of stops) for (const b of a.next.map(id => stops[id])) for (let i = 0; i <= 20; i++) {
        const [x, y] = [a.x + (b.x - a.x) * i / 20, a.y + (b.y - a.y) * i / 20];
        expect(terrain[Math.round(y)][Math.round(x)]).not.toBe('WATER');
      }
    }
  });

  it('has a chest and a lair in every land', () => {
    for (const { stops } of acts) {
      expect(stops.some(s => s.kind === 'treasure')).toBe(true);
      expect(stops.some(s => s.kind === 'lair')).toBe(true);
      expect(stops.some(s => s.kind === 'camp' && s.step < STEPS - 1)).toBe(true);
    }
  });

  it('gets harder', () => {
    const tiers = [0, 1, 2, 3, 4].flatMap(act => [0, STEPS / 2].map(step => tierAt(act, step)));
    expect(tiers).toEqual([1, 1, 1, 2, 2, 2, 2, 3, 3, 3]);
  });
});

describe('@engine @overworld The Ascent', () => {
  it('is the same from the same seed', () => {
    const [a, b] = [start(5), start(5)];
    expect(a).toEqual(b);
    expect(start(6).act).not.toEqual(a.act);
    expect([...run().order].sort()).toEqual([...COLORS].sort());
  });

  it('sets out with more life than a campaign, and a deck the duel can play', () => {
    const view = start(5, { color: 'G', name: ' Tala ' });
    expect(view.you).toMatchObject({ color: 'G', life: 20 + NUMBERS.extraLife, gold: NUMBERS.startGold, name: 'Tala' });
    expect(unsupportedCards(run().deck.map(id => CARDS.get(id)), false)).toEqual([]);
  });

  it('only goes where a path leads', () => {
    const view = start(5);
    const open = view.act.stops.filter(s => s.open).map(s => s.id);
    expect(open).toEqual(view.act.stops[0].next);
    expect(() => travel(view.act.stops.at(-1).id)).toThrow();
    expect(travel(open[0]).act.stops.some(s => s.open)).toBe(false);
  });

  it('pays for a won duel, and lets the player pick a card', () => {
    const before = start(5);
    travel(before.act.stops[0].next[0]);
    const { duel } = choose('fight');
    expect(duel).toMatchObject({ life: 30, ante: false, field: LANDS[before.act.color], ruleset: 'CLASSIC' });
    const { window, you } = finish(true, 12);
    expect(you.life).toBe(12 + NUMBERS.afterWin);
    expect(you.gold).toBeGreaterThan(before.you.gold);
    expect(new Set(window.cards.map(c => c.card)).size).toBe(NUMBERS.choice);
    const deck = run().deck.length;
    const after = choose(window.cards[0].id);
    expect(after.window).toBeNull();
    expect(after.you.deck).toBeGreaterThan(deck);
    expect(after.act.stops.filter(s => s.open).length).toBeGreaterThan(0);
  });

  it('starts with proven cards of one color', () => {
    for (const color of COLORS) for (let seed = 1; seed <= 5; seed++) {
      start(seed, { color });
      const cards = run().deck.map(id => CARDS.get(id));
      expect(cards).toHaveLength(NUMBERS.lands + NUMBERS.creatures + NUMBERS.spells);
      expect(cards.filter(c => !isLand(c)).every(c => c.color === color && c.rarity !== 'R')).toBe(true);
      expect(cards.filter(isCre).length).toBeGreaterThanOrEqual(NUMBERS.creatures - 1);
    }
  });

  it.each(COLORS)('only offers cards that fit the starting color, %s', color => {
    const { seen } = play(start(3, { color }), list => list.at(-1));
    const offered = seen.filter(v => ['reward', 'shop'].includes(v.window?.kind)).flatMap(v => v.window.cards.map(c => CARDS.get(c.card)));
    expect(offered.length).toBeGreaterThan(40);
    expect(offered.filter(c => c.color && c.color !== color)).toEqual([]);
    expect(offered.filter(c => c.color === color).length).toBeGreaterThan(offered.length * 0.6);
    // A Mox of another color would be as strange as a card of one.
    expect(offered.filter(c => c.id.startsWith('mox_')).every(c => c.activated.mana === color)).toBe(true);
    expect(new Set(run().deck.map(id => CARDS.get(id).color).filter(Boolean))).toEqual(new Set([color]));
  });

  it('forgives a defeat, and ends with the third', () => {
    const [first] = start(5).act.stops[0].next;
    let view;
    for (let left = NUMBERS.defeats - 1; left > 0; left--) {
      travel(first);
      const { seed } = choose('fight').duel;
      view = finish(false, 0);
      expect(view).toMatchObject({ over: null, you: { life: 15 }, window: { kind: 'defeat' }, act: { at: 0 } });
      view = choose('up');
      expect(view.act.stops.find(s => s.id === first)).toMatchObject({ open: true, done: false });
      expect(view.duel).toBeNull();
      expect(seed).toBeTypeOf('number');
    }
    expect(view.task).toContain('last');
    travel(first);
    choose('fight');
    view = finish(false, 0);
    expect(view).toMatchObject({ over: 'lost', window: { kind: 'over' }, score: 0 });
    expect(choose('leave').window).toBeNull();
  });

  it('goes back a step after a duel that broke down', () => {
    const [first] = start(5).act.stops[0].next;
    travel(first);
    choose('fight');
    const view = JSON.parse(ascent.finishDuel('{}'));
    expect(view.act).toMatchObject({ at: 0 });
    expect(view.act.stops.find(s => s.id === first)).toMatchObject({ open: true, done: false });
  });

  it('keeps enough lands in the deck', () => {
    start(5);
    for (let i = 0; i < 25; i++) {
      Object.assign(run(), { page: ['reward', '', '', ['shivan_dragon'], null] });
      choose('shivan_dragon');
    }
    const lands = run().deck.filter(id => isLand(CARDS.get(id))).length;
    expect(lands / run().deck.length).toBeGreaterThan(NUMBERS.landShare - 0.03);
  });

  it('guards a relic in each lair, and none twice', () => {
    start(5);
    for (let i = 1; i <= Object.keys(RELICS).length; i++) {
      visit('lair');
      expect(choose('fight').duel.field).toBe('DUNGEON');
      const { relics } = finish(true);
      expect(new Set(relics).size).toBe(i);
    }
    visit('lair');
    choose('fight');
    expect(finish(true).relics).toHaveLength(Object.keys(RELICS).length);
  });

  it('gives every relic its use', () => {
    start(5);
    Object.assign(run(), { relics: Object.keys(RELICS) });
    run().you.gold = 500;
    travel(run().act.stops[0].next[0]);
    const { duel } = choose('fight');
    expect(duel).toMatchObject({ handBonus: 1, opponentLife: 6 - 3 });
    const { window, you } = finish(true, 5);
    expect(you.life).toBe(5 + NUMBERS.afterWin + 4);
    expect(window.cards).toHaveLength(NUMBERS.choice + 1);
    const others = choose('mirror').window;
    expect(others.cards.map(c => c.id)).not.toEqual(window.cards.map(c => c.id));
    expect(others.choices.map(c => c.id)).toEqual(['skip']);
    choose('skip');
    expect(run().scrolls).toHaveLength(1);
    visit('camp');
    expect(choose('rest').you.life).toBe(30);
    visit('castle');
    expect(choose('fight').duel.opponentLife).toBe(9 - 4);
    expect(finish(true, 30).you).toMatchObject({ life: 34, maxLife: 34 });
    choose('skip');
    choose('skip');
    choose('on');
    const shop = visit('shop').window;
    expect(shop.choices.map(c => c.id).filter(id => !id.startsWith('scroll:'))).toEqual(['forget', 'leave']);
    expect(shop.choices.find(c => c.id === 'forget').label).toContain('23 gold');
  });

  it('sells cards and relics, and forgets cards for more gold each time', () => {
    start(5);
    run().you.gold = 1000;
    let { window } = visit('shop');
    expect(window.cards).toHaveLength(NUMBERS.shopCards);
    expect(choose(window.cards[0].id).window.cards).toHaveLength(NUMBERS.shopCards - 1);
    expect(choose(window.choices.find(c => c.id.startsWith('relic:')).id).relics).toHaveLength(1);
    const size = run().deck.length;
    choose('forget');
    ({ window } = choose(run().deck[0]));
    expect(run().deck).toHaveLength(size - 1);
    expect(window.choices.find(c => c.id === 'forget').label).toContain('45 gold');
    expect(choose('leave').window).toBeNull();
  });

  it('gives relics that change the player their effect at once', () => {
    start(5);
    run().relics = Object.keys(RELICS).filter(id => !['amulet', 'feather'].includes(id));
    for (let i = 0; i < 2; i++) { visit('lair'); choose('fight'); finish(true, 30); choose('skip'); }
    expect(run()).toMatchObject({ you: { maxLife: 35 }, left: NUMBERS.defeats + 1 });
  });

  describe('scrolls', () => {
    const meet = (scrolls, kind = 'fight') => {
      start(5, { color: 'R' });
      run().scrolls = scrolls;
      return kind === 'fight' ? travel(run().act.stops[0].next[0]) : visit(kind);
    };

    it('change the duel they are read before, and are gone then', () => {
      meet(['fire', 'fire', 'insight']);
      choose('read:fire');
      const { window } = choose('read:insight');
      expect(window.lines.join(' ')).toContain('2 more cards');
      expect(run().scrolls).toEqual(['fire']);
      expect(choose('fight').duel).toMatchObject({ opponentLife: 6 - 5, handBonus: 2 });
      finish(false, 0);
      choose('up');
      travel(run().act.stops[0].next[0]);
      expect(choose('fight').duel).toMatchObject({ opponentLife: 6, handBonus: 0 });
    });

    it('never leave an opponent without life', () => {
      meet(['fire', 'fire']);
      choose('read:fire');
      choose('read:fire');
      expect(choose('fight').duel.opponentLife).toBe(1);
    });

    it('call a card into the opening hand, out of the deck', () => {
      meet(['calling']);
      const { window } = choose('read:calling');
      expect(window.cards.some(c => isLand(CARDS.get(c.card)))).toBe(false);
      expect(run().scrolls).toEqual(['calling']);
      const { card } = window.cards[0];
      choose(card);
      const { duel } = choose('fight');
      expect(duel.hand).toEqual([card]);
      expect([...duel.playerDeck, card].sort()).toEqual([...run().deck].sort());
      const flow = createDuelFlow(createDuelHost());
      const { view } = JSON.parse(flow.begin(JSON.stringify(duel)));
      expect(view.you.hand).toHaveLength(7);
      expect(view.you.hand.some(c => c.id === card)).toBe(true);
    });

    it('silence a castle, and only that', () => {
      expect(meet(['silence']).window.choices.map(c => c.id)).toEqual(['fight']);
      const { window } = meet(['silence', 'mist'], 'castle');
      expect(window.choices.map(c => c.id)).toEqual(['read:silence', 'fight']);
      choose('read:silence');
      expect(choose('fight').duel.castleMod).toBeUndefined();
    });

    it('lead past an enemy without a reward', () => {
      const gold = meet(['mist']).you.gold;
      const view = choose('read:mist');
      expect(view).toMatchObject({ window: null, duel: null, you: { gold } });
      expect(view.act.stops.some(s => s.open)).toBe(true);
    });

    it('heal on the way, too', () => {
      start(5);
      Object.assign(run(), { scrolls: ['healing', 'fire'] });
      run().you.life = 10;
      ascent.open('scrolls');
      expect(choose('read:healing').you.life).toBe(22);
      expect(choose('leave').window).toBeNull();
    });

    it('are sold until the player can carry no more', () => {
      start(5);
      run().you.gold = 1000;
      run().scrolls = ['fire', 'fire'];
      const { window } = visit('shop');
      const [first] = window.choices.filter(c => c.id.startsWith('scroll:'));
      const after = choose(first.id);
      expect(after.scrolls).toHaveLength(NUMBERS.scrolls);
      expect(after.window.choices.filter(c => c.id.startsWith('scroll:')).every(c => c.off)).toBe(true);
    });

    it('all say what they do', () => {
      for (const { name, desc } of [...Object.values(SCROLLS), ...Object.values(RELICS)]) expect(name.length * desc.length).toBeGreaterThan(0);
      ascent.start(JSON.stringify({ seed: 1 }));
      expect(run().scrolls).toHaveLength(1);
    });
  });

  it('has events that all end, whatever is chosen', () => {
    start(1);
    visit('event');
    const names = [run().page[1], ...run().events];
    expect(names).toHaveLength(14);
    for (const name of names) for (let seed = 1; seed <= 3; seed++) for (let option = 0; option < 2; option++) {
      start(seed);
      visit('event');
      run().page = ['event', name];
      run().you.life = 11;
      let view = choose(JSON.parse(ascent.resume(ascent.save())).view.window.choices[option].id);
      for (let i = 0; i < 5 && (view.window || view.duel); i++) {
        view = view.duel ? finish(true) : choose([...view.window.cards ?? [], ...view.window.choices].find(c => !c.off && c.id !== 'back').id);
      }
      expect(view).toMatchObject({ window: null, duel: null, over: null });
      expect(view.you.life).toBeGreaterThan(0);
      expect(view.you.life).toBeLessThanOrEqual(view.you.maxLife);
      expect(view.act.stops.some(s => s.open)).toBe(true);
    }
  });

  it('fights an old duelist for a relic, also at the second try', () => {
    start(1);
    visit('event');
    run().page = ['event', 'duelist'];
    const { at } = run();
    choose('accept');
    choose('fight');
    finish(false, 0);
    const back = choose('up');
    expect(back.act.stops.find(s => s.id === at)).toMatchObject({ kind: 'fight', open: true, done: false });
    travel(at);
    choose('fight');
    expect(finish(true).relics).toHaveLength(1);
  });

  it('says on the map who stands where, just as it is once the player gets there', () => {
    const view = start(5);
    run().relics = ['horn', 'crown'];
    const stop = view.act.stops.find(s => s.open);
    const about = JSON.parse(ascent.resume(ascent.save())).view.act.stops.find(s => s.id === stop.id).about;
    travel(stop.id);
    const { duel } = choose('fight');
    expect(about).toBe(`${ARCHETYPES[duel.opponent].name}, ${duel.opponentLife} life`);
    expect(finish(true).act.stops.find(s => s.id === stop.id).about).toBeNull();
    expect(view.act.stops.filter(s => s.about).map(s => s.kind)).toEqual(expect.arrayContaining(['fight', 'lair', 'castle']));
    expect(view.act.stops.find(s => s.kind === 'camp').about).toBeNull();
  });

  describe('themes', () => {
    const all = [THEMES, SPECTRAL_THEMES].flatMap(Object.entries).flatMap(([color, themes]) => Object.entries(themes).map(([name, ids]) => [color, name, ids]));

    it.each(all)('has %s %s of cards that can be played', (color, _, ids) => {
      const cards = ids.map(id => CARDS.get(id));
      expect(cards.every(Boolean)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
      expect(cards.filter(c => c.color && c.color !== color)).toEqual([]);
      expect(unsupportedCards(cards, false)).toEqual([]);
      expect(cards.filter(c => c.rarity !== 'R').length).toBeGreaterThan(1);
    });

    it('never has a card in two themes of a color', () => {
      for (const themes of Object.values(THEMES)) expect(new Set(Object.values(themes).flat()).size).toBe(Object.values(themes).flat().length);
    });

    it('come up more often the more of it the deck has, and say so', () => {
      const share = extra => {
        let goblins = 0;
        for (let seed = 1; seed <= 120; seed++) {
          start(seed);
          run().deck.push(...Array(extra).fill('goblin_king'));
          visit('fight');
          choose('fight');
          goblins += finish(true).window.cards.filter(c => c.label === 'Goblins').length;
        }
        return goblins;
      };
      const [without, with8] = [share(0), share(8)];
      expect(without).toBeGreaterThan(20);
      expect(with8).toBeGreaterThan(without * 1.3);
    });
  });

  describe('what mages leave behind', () => {
    const beat = () => { visit('castle'); choose('fight'); finish(true, 20); return choose('skip'); };
    const owning = (relic, seed = 5) => {
      start(seed);
      beat();
      run().page = ['spoils', [relic]];
      choose(relic);
      return choose('on');
    };

    it('is a choice of three that the player does not have yet', () => {
      start(5);
      for (let act = 0; act < 4; act++) {
        const { window } = beat();
        const ids = window.choices.map(c => c.id).filter(id => id !== 'skip');
        expect(new Set(ids).size).toBe(3);
        expect(ids.every(id => GREAT_RELICS[id] && !run().relics.includes(id))).toBe(true);
        choose(ids[0]);
        choose('on');
      }
      expect(run().relics).toHaveLength(4);
      // The last one leaves nothing, because nobody comes after.
      expect(beat().window.kind).toBe('victory');
    });

    const life = kind => { visit(kind); return choose('fight').duel; };
    it('keeps its promises, and asks its price', () => {
      owning('crown');
      run().act.color = 'G';
      const usual = life('castle').opponentLife;
      expect([usual, run().duel.handBonus]).toEqual([16, 2]);
      owning('mask');
      run().act.color = 'G';
      expect([life('castle').opponentLife, run().left]).toEqual([Math.round(12 * 0.75), NUMBERS.defeats - 1]);
      expect(owning('giant').you).toMatchObject({ maxLife: 45 });
      expect(visit('camp').window.choices.map(c => Boolean(c.off))).toEqual([true, false]);
      expect(owning('idol').you.maxLife).toBe(22);
      life('fight');
      expect(finish(true, 5).you.life).toBe(5 + NUMBERS.afterWin + 8);
      owning('codex');
      life('fight');
      expect(finish(true).window.cards).toHaveLength(NUMBERS.choice - 1);
    });

    it('changes shops, scrolls and cards', () => {
      owning('seal');
      run().you.gold = 500;
      const { window } = visit('shop');
      expect(window.choices.find(c => c.id === 'forget').label).toContain('15 gold');
      expect(window.choices.some(c => c.id.startsWith('scroll:'))).toBe(false);
      expect(run().scrolls).toEqual([]);
      owning('bowl');
      expect(visit('shop').window.cards).toEqual([]);
      choose('leave');
      life('fight');
      finish(true, 10);
      expect(choose('skip').you.maxLife).toBe(33);
      const { deck } = owning('prism').you;
      expect(deck).toBe(29);
      expect(run().deck.filter(id => CARDS.get(id).rarity === 'C' && !isLand(CARDS.get(id)))).toEqual([]);
    });
  });

  describe('a second color', () => {
    const beat = () => { visit('castle'); choose('fight'); finish(true, 20); choose('skip'); return choose('skip').window; };
    const chaos = { color: 'R', cards: 'SPECTRAL_CHAOS' };

    it('is offered once, after the first mage, and only with Spectral Chaos', () => {
      start(5);
      expect(beat().kind).toBe('victory');
      start(5, chaos);
      const window = beat();
      expect([window.kind, window.choices.map(c => c.id)]).toEqual(['second', ['W', 'U', 'B', 'G', 'skip']]);
      expect(choose('skip').window.kind).toBe('victory');
      choose('on');
      expect(beat().kind).toBe('victory');
      expect(run().second).toBeNull();
    });

    it('brings lands, cards of both colors, and the land for the two', () => {
      const sold = colors => {
        start(5, chaos);
        beat();
        const before = run().deck.length;
        choose(colors ? 'W' : 'skip');
        expect(run().deck.slice(before)).toEqual(colors ? ['plains', 'plains', 'plains'] : []);
        choose('on');
        const seen = [];
        for (let i = 0; i < 25; i++) seen.push(...visit('shop').window.cards.map(c => CARDS.get(c.card)));
        return seen;
      };
      const found = new Set(sold(true).map(c => (isLand(c) ? c.id : [...c.color].sort().join(''))));
      expect(found).toEqual(new Set(['', 'R', 'W', 'RW', 'mesa']));
      expect(new Set(sold(false).map(c => c.color))).toEqual(new Set(['', 'R']));
    });

    it('gets the land that comes with a card, if it is shorter of them', () => {
      start(5, chaos);
      Object.assign(run(), { second: 'W', deck: ['mountain', 'mountain', 'plains', 'fireblast_spectral', 'ghost_rider', 'ghost_rider', 'ghost_rider'] });
      run().page = ['reward', '', '', ['pegasus_rider'], null];
      choose('pegasus_rider');
      expect(run().deck.at(-1)).toBe('plains');
    });
  });

  describe('the wish before setting out', () => {
    const wish = (id, seed = 5) => { start(seed); run().page = ['gift', [id]]; return choose(id); };

    it('is one of three, and only then the way is open', () => {
      const { view } = JSON.parse(ascent.start(JSON.stringify({ seed: 5 })));
      expect(view.window).toMatchObject({ kind: 'gift' });
      expect(view.window.choices).toHaveLength(3);
      expect(view.act.stops.some(s => s.open)).toBe(false);
    });

    it('comes true', () => {
      expect(wish('life').you).toMatchObject({ life: 36, maxLife: 36 });
      expect(wish('gold').you.gold).toBe(140);
      expect(wish('scrolls').scrolls).toHaveLength(3);
      expect(wish('rare').window.cards.every(c => CARDS.get(c.card).rarity === 'R')).toBe(true);
      expect(wish('relic')).toMatchObject({ window: null, you: { maxLife: expect.any(Number) }, relics: [expect.any(String)] });
      wish('great');
      expect(GREAT_RELICS[run().relics[0]]).toBeTruthy();
      expect(run().left).toBe(NUMBERS.defeats - 1 - (run().relics[0] === 'mask' ? 1 : 0));
    });

    it('gives three different cards of a theme', () => {
      const before = 29;
      wish('theme:Goblins');
      expect(new Set(run().deck.slice(before).filter(id => THEMES.R.Goblins.includes(id))).size).toBe(3);
    });

    it('forgets two cards, or only one', () => {
      wish('forget');
      const size = run().deck.length;
      choose(run().deck[0]);
      expect(choose(run().deck[0]).window).toBeNull();
      expect(run().deck).toHaveLength(size - 2);
      wish('forget');
      choose(run().deck[0]);
      expect(choose('leave').window).toBeNull();
    });

    it('makes the first land a quiet one', () => {
      const usual = visitLife(start(5));
      wish('easy');
      expect(visitLife()).toBe(Math.round(usual / 2));
    });
    const visitLife = () => { visit('fight'); return choose('fight').duel.opponentLife; };
  });

  it('goes on from a save with a shop that had one relic', () => {
    start(5);
    visit('shop');
    const old = JSON.parse(ascent.save());
    const { stock } = old.state.run.act.stops.find(s => s.stock);
    stock.relic = 'horn';
    delete stock.relics;
    expect(JSON.parse(ascent.resume(JSON.stringify(old))).view.window.choices.some(c => c.id === 'relic:horn')).toBe(true);
  });

  describe('ascension levels', () => {
    const at = level => start(5, { color: 'R', level });
    const meet = (level, kind) => {
      at(level);
      const { window } = visit(kind);
      return { window, duel: choose('fight').duel };
    };

    it('each change one number, and keep those below', () => {
      expect(LEVELS).toHaveLength(20);
      LEVELS.forEach(([text, changes], i) => {
        expect(text).toMatch(/\.$/);
        const [before, after] = [numbersAt(i), numbersAt(i + 1)];
        const changed = Object.keys(after).filter(key => after[key] !== before[key]);
        expect(changed).toEqual(Object.keys(changes));
      });
      expect(numbersAt(0)).toEqual(NUMBERS);
      expect(() => at(21)).toThrow();
    });

    it('set the player out weaker', () => {
      expect(at(5).you).toMatchObject({ life: 30, maxLife: 30 });
      expect(at(6).you).toMatchObject({ life: 25, maxLife: 30 });
      expect(at(14).you).toMatchObject({ life: 20, maxLife: 25 });
    });

    it('make every kind of opponent stronger', () => {
      const life = (level, kind) => meet(level, kind).duel.opponentLife;
      expect([life(0, 'castle'), life(4, 'castle'), life(19, 'castle')]).toEqual([9, 13, 17]);
      expect(life(3, 'lair') - life(0, 'lair')).toBe(3);
      expect(life(18, 'lair') - life(0, 'lair')).toBeGreaterThanOrEqual(6);
      expect(meet(7, 'lair').duel.castleMod).toBeUndefined();
      expect(meet(8, 'lair').duel.castleMod).toBeTruthy();
    });

    it("are not needed for Karag's Inferno, which hurts only the player", () => {
      const lives = castleMod => {
        const host = createDuelHost();
        host.start(JSON.stringify({ seed: 1, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE', life: 20, opponentLife: 20, castleMod }));
        host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { active: 'p', phase: 'END' } });
        for (let i = 0; i < 5 && host.current().active === 'p'; i++) host.apply({ type: 'ADVANCE_PHASE' });
        const { p, o } = host.current();
        host.end();
        return [p.life, o.life];
      };
      expect([lives({ name: 'Inferno' }), lives({ name: 'Inferno', sparesMage: true })]).toEqual([[19, 19], [19, 20]]);
    });

    it('put more lairs on the way', () => {
      const lairs = level => { let n = 0; for (let seed = 1; seed <= 150; seed++) n += start(seed, { level }).act.stops.filter(s => s.kind === 'lair').length; return n; };
      expect(lairs(1)).toBeGreaterThan(lairs(0) * 1.2);
    });

    it('leave a land in the deck that nothing gets out', () => {
      at(10);
      const { curse } = run();
      expect(curse).not.toBe('mountain');
      expect(run().deck.filter(id => id === curse)).toHaveLength(1);
      visit('camp');
      expect(choose('forget').window.cards.some(c => c.card === curse)).toBe(false);
    });

    it('heal and pay less', () => {
      at(16);
      run().you.life = 5;
      expect(visit('camp').window.choices[0].label).toBe('Rest, 8 life');
      run().you.gold = 100;
      expect(visit('shop').window.choices[0].label).toContain('38 gold');
      visit('castle');
      choose('fight');
      finish(true, 5);
      choose('skip');
      choose('skip');
      expect(choose('on').you.life).toBe(20);
    });

    it('are worth more, and say which one is open next', () => {
      const { view } = play(at(4));
      const rows = Object.fromEntries(view.window.rows.map(r => [r.text, Number(r.note)]));
      const sum = Object.entries(rows).filter(([text]) => !/Score|level/.test(text)).reduce((all, [, worth]) => all + worth, 0);
      expect(rows.Score).toBe(sum + Math.round(sum * 0.2));
      expect(view.window.lines[0]).toContain('level 5');
      expect(view).toMatchObject({ score: rows.Score, act: { level: 4 } });
    });

    it('can be read on the way', () => {
      expect(at(0).menu.some(m => m.id === 'levels')).toBe(false);
      expect(at(3).menu.find(m => m.id === 'levels').tucked).toBe(true);
      expect(JSON.parse(ascent.open('levels')).window.rows.map(r => r.text)).toEqual(LEVELS.slice(0, 3).map(([text]) => text));
    });

    it('end with Arzakon on the last one, who stays until he is beaten', () => {
      let view = at(20);
      for (let i = 0; i < 600 && view.window?.title !== 'Arzakon'; i++) {
        if (view.duel) view = finish(true, view.duel.life);
        else if (view.window) view = choose(([...view.window.choices, ...view.window.cards ?? []].find(c => !c.off && !c.fixed && !['back', 'read:mist', 'forget'].includes(c.id)) ?? { id: 'forget' }).id);
        else view = travel(view.act.stops.find(s => s.open).id);
      }
      expect(run().defeated).toHaveLength(5);
      run().relics = [];
      run().scrolls = ['mist', 'silence'];
      run().left = 3;
      expect(view.window.choices.map(c => c.id).filter(id => id.startsWith('read:mist') || id === 'read:silence')).toEqual([]);
      const { duel } = choose('fight');
      expect(duel).toMatchObject({ opponent: 'FIVE_COLOR_BOMB', foe: 'Arzakon', field: 'CASTLE', fieldColor: null });
      expect(JSON.parse(ascent.finishDuel('{}')).window.title).toBe('Arzakon');
      choose('fight');
      finish(false, 0);
      expect(choose('up').window.title).toBe('Arzakon');
      choose('fight');
      view = finish(true, 3);
      expect(view).toMatchObject({ over: 'won', window: { kind: 'over' } });
      expect(view.window.lines[0]).toContain('no level above');
    });

    it('go on from a save', () => {
      at(20);
      const text = ascent.save();
      const other = createAscent();
      other.resume(text);
      expect(other.save()).toBe(text);
      const old = JSON.parse(text);
      delete old.state.run.level;
      expect(JSON.parse(other.resume(JSON.stringify(old))).view.act.level).toBe(0);
    });
  });

  it.each([1, 2, 3])('leads past five mages to the end, seed %i', seed => {
    const random = createSeededRandom(seed);
    const { view, seen } = play(start(seed), list => list[Math.floor(random() * list.length)]);
    expect(view).toMatchObject({ over: 'won', window: { kind: 'over' } });
    expect(view.score).toBeGreaterThan(1000);
    const bosses = seen.filter(v => v.duel?.field === 'CASTLE');
    expect(bosses.map(v => v.duel.fieldColor)).toEqual(run().order);
    // Mortis and Karag have less than the others.
    const lives = run().order.map((color, i) => Math.round([9, 12.24, 15.47, 19.72, 24.48][i] * (NUMBERS.mageLife[color] ?? 1)));
    expect(bosses.map(v => v.duel.opponentLife + (v.relics.includes('scale') ? 4 : 0))).toEqual(lives);
    expect(seen.filter(v => v.act.at === 0 && !v.window).every(v => v.you.life >= v.you.maxLife)).toBe(true);
  });

  it('goes on from a save as if nothing had happened', () => {
    const other = createAscent();
    let view = start(9);
    for (let i = 0; i < 80 && !view.over; i++) {
      const text = ascent.save();
      const back = JSON.parse(other.resume(text)).view;
      expect(back).toEqual({ ...view, news: [] });
      expect(other.save()).toBe(text);
      if (view.duel) view = finish(true, view.duel.life);
      else if (view.window) view = choose([...view.window.choices, ...view.window.cards ?? []].find(c => !c.off && !c.fixed && c.id !== 'forget').id);
      else view = travel(view.act.stops.find(s => s.open).id);
    }
    expect(() => ascent.resume('{"format":1}')).toThrow();
  });
});
