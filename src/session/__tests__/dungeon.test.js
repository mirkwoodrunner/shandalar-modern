/**
 * @module-tag engine
 * @module-tag overworld
 */
// Walking through a dungeon, against docs/SYSTEMS.md, Sections 9 and 34.8.

import { beforeEach, describe, expect, it } from 'vitest';
import { createCampaign } from '../campaign.js';
import { CARDS } from '../cardPool.js';

let campaign;
beforeEach(() => { campaign = createCampaign(); campaign.start('{"seed":7,"color":"G"}'); });

const run = () => campaign.current();
const here = () => run().dungeon;
const world = () => campaign.world.current();
const pass = (slices, input = {}) => JSON.parse(campaign.pass(slices, JSON.stringify(input)));
const choose = id => JSON.parse(campaign.choose(id));
const finish = (won, life = 9) => JSON.parse(campaign.finishDuel(JSON.stringify({ won, life })));
const news = view => view.news.map(n => n.text).join(' ');
const middle = ({ x, y }) => ({ x: x + 0.5, y: y + 0.5 });

/** Stands the player at a dungeon they know of. */
function visit(tile = world().tiles.flat().find(t => t.structure === 'DUNGEON')) {
  world().enemies = [];
  tile.dungeonData.clued = true;
  campaign.world.jump(tile);
  world().visited = null;
  return pass(1);
}
function enter() {
  visit();
  return choose('enter');
}
/** Puts the player beside somebody or something, a step away from meeting it. */
function beside(thing) {
  for (const row of here().tiles) for (const cell of row) cell.revealed = true;
  const next = here().tiles.flat().find(c => c.type !== 'WALL' && Math.abs(c.x - thing.x) + Math.abs(c.y - thing.y) === 1
    && ![...here().foes, ...here().things].some(t => t.x === c.x && t.y === c.y));
  Object.assign(here().player, middle(next));
  here().visited = null;
}
function meet(foe) {
  beside(foe);
  return pass(30, middle(foe));
}
/** A layout of our own: # is wall, S the entrance, X the exit, C a chest, and E an enemy, all in one room. */
function build(...rows) {
  enter();
  const at = mark => rows.flatMap((row, y) => [...row].map((c, x) => c === mark && { x, y }).filter(Boolean));
  const [start] = at('S');
  Object.assign(here(), {
    tiles: rows.map((row, y) => [...row].map((c, x) => ({ x, y, type: c === '#' ? 'WALL' : 'FLOOR', revealed: c !== '#' }))),
    foes: at('E').map((spot, i) => ({ id: 10 + i, ...spot, name: 'Goblin Raider', tier: 1, deck: 'RED_AGGRO', room: 1, color: 'R' })),
    things: [
      { id: 0, ...start, kind: 'ENTRANCE' }, ...at('X').map(spot => ({ id: 1, ...spot, kind: 'EXIT' })),
      ...at('C').map((spot, i) => ({ id: 20 + i, ...spot, kind: 'CHEST', room: 1, gold: 35, rarity: i ? null : 'U' })),
    ],
    player: { ...middle(start), dir: [0, 1], moving: false }, visited: 0,
  });
}

describe('@engine @overworld Dungeons', () => {
  it('open only to those who know of them', () => {
    const tile = world().tiles.flat().find(t => t.structure === 'DUNGEON');
    campaign.world.jump(tile);
    world().visited = null;
    world().enemies = [];
    expect(pass(1).window).toBeNull();
    expect(visit(tile).window.choices.map(c => c.id)).toEqual(['enter', 'leave']);
    expect(choose('leave').dungeon).toBeUndefined();
  });

  it('start at the entrance, with only what can be seen from there', () => {
    const { dungeon, player, window, menu, task } = enter();
    const [entrance] = dungeon.things;
    expect(entrance).toMatchObject({ kind: 'ENTRANCE', x: Math.floor(player.x), y: Math.floor(player.y) });
    expect(window).toBeNull();
    expect(menu.map(m => m.id)).toEqual(['chronicle', 'rules']);
    expect(task).toMatch(/^\d+ enem(y|ies) left$/);
    const cells = here().tiles.flat().filter(c => c.type !== 'WALL');
    const floor = dungeon.rows.join('').replace(/[^.]/g, '').length;
    expect(floor).toBe(cells.filter(c => c.revealed).length);
    expect(floor).toBeLessThan(cells.length);
    expect(dungeon.rows[entrance.y][entrance.x]).toBe('.');
  });

  it('have no chest in the first room, where nobody guards it', () => {
    for (let seed = 1; seed < 30; seed++) {
      campaign.start(JSON.stringify({ seed }));
      enter();
      expect(here().things.filter(t => t.kind === 'CHEST' && t.room === 0)).toEqual([]);
      expect(here().foes.length).toBeGreaterThan(0);
    }
  });

  it('count as a lair entered, however often they are gone into', () => {
    visit();
    campaign.current().lairs = ['a', 'b', 'c', 'd'];
    world().enemies = [{ id: 900, x: 0.5, y: 0.5, dir: [0, 1], moving: false, goal: null, wait: 99, tier: 1, level: 1, name: 'Reef Dancer', archKey: 'REEF_DANCER', color: 'U', henchman: false }];
    choose('enter');
    const { lairs } = campaign.current();
    expect(lairs).toHaveLength(5);
    // Who is now too weak for the mix has made way.
    expect(world().enemies[0].level).toBeGreaterThanOrEqual(5);
    campaign.current().dungeon = null;
    enter();
    expect(campaign.current().lairs).toEqual(lairs);
  });

  it('stop the clock of the land, but not the one the player sees', () => {
    const { time } = enter();
    here().foes = []; // Walking into one would stop both clocks.
    const { hunger } = JSON.parse(campaign.save()).state.threats;
    const before = world().time;
    const after = pass(300, { dx: 1, dy: 0 });
    expect(after.time).toBeCloseTo(time + 10);
    expect(world().time).toBe(before);
    expect(after.attacks).toEqual([]);
    expect(JSON.parse(campaign.save()).state.threats.hunger).toBe(hunger);
  });

  it('have walls that stop the player, and show more around the corner', () => {
    build('#######', '#S....#', '#####.#', '#X....#', '#######');
    for (const cell of here().tiles.flat()) cell.revealed = cell.y === 1 && cell.x > 0 && cell.x < 6;
    expect(pass(1).dungeon.rows).toEqual(['#######', '#.....#', '##### #', '       ', '       ']);
    expect(pass(60, { dx: 0, dy: 1 }).player.y).toBeLessThan(1.71);
    const round = pass(120, { x: 5.5, y: 1.5 });
    expect(round.dungeon.rows).toEqual(['#######', '#.....#', '#####.#', '     .#', '    ###']);
  });

  it('have guards who come for whoever they see, so there is no way around', () => {
    build('#########', '#.......#', '#S...E.X#', '#.......#', '#########');
    // Standing at the entrance wakes nobody.
    expect(pass(60).met).toBeNull();
    let view = pass(1, { x: 7.5, y: 1.5 });
    for (let i = 0; i < 200 && !view.met; i++) view = pass(1);
    expect(view.met).toMatchObject({ id: 10, name: 'Goblin Raider' });
    expect(view.window).toMatchObject({ kind: 'encounter', choices: [{ id: 'fight' }] });
  });

  it('have guards who follow around a corner', () => {
    build('#######', '#S....#', '#####.#', '#E....#', '#######');
    here().foes[0].awake = true;
    let view = pass(1);
    for (let i = 0; i < 200 && !view.met; i++) view = pass(1);
    expect(view.met).toMatchObject({ id: 10 });
  });

  it('go on after a won duel, with the life that is left', () => {
    enter();
    const [foe] = here().foes;
    const left = here().foes.length - 1;
    const { window } = meet(foe);
    expect(window.title).toBe(foe.name);
    expect(choose('fight').duel).toMatchObject({ opponent: foe.deck, life: 20 });
    const gold = run().you.gold;
    const view = finish(true, 4);
    expect(view.dungeon.foes).toBe(left);
    expect(view.you).toMatchObject({ life: 4 });
    expect(view.you.gold).toBeGreaterThanOrEqual(gold + 5);
    expect(pass(5).window).toBeNull();
    meet(here().foes[0]);
    expect(choose('fight').duel.life).toBe(4);
  });

  it('throw out whoever loses, and are different the next time', () => {
    enter();
    const { id } = here();
    meet(here().foes[0]);
    choose('fight');
    const view = finish(false, 0);
    expect(view.dungeon).toBeUndefined();
    expect(view.you.life).toBe(Math.ceil(view.you.maxLife / 2));
    expect(view.place).toMatchObject({ kind: 'DUNGEON' });
    expect(run().cleared).toBe(0);
    enter();
    expect(here().id).not.toBe(id);
  });

  it('do not trap the player with a duel that breaks down', () => {
    enter();
    const count = here().foes.length;
    meet(here().foes[0]);
    choose('fight');
    const view = finish(null);
    expect(view.dungeon.foes).toBe(count - 1);
    expect(pass(5).window).toBeNull();
  });

  it('open a chest once its room is clear', () => {
    // The guard is too far off to notice anyone at the chest.
    build('##############', '#S.C......E.X#', '##############');
    let view = pass(60, { x: 3.5, y: 1.5 });
    expect(news(view)).toBe('Goblin Raider guards this chest.');
    expect(news(pass(30))).toBe('');
    pass(200, { x: 10.5, y: 1.5 });
    choose('fight');
    finish(true);
    // Whether they still stand on it or have to come back to it.
    if (!run().page) { view = pass(1); if (!view.window) view = pass(60, { x: 3.5, y: 1.5 }); }
    expect(view.window).toMatchObject({ title: 'Treasure', cards: [{ id: 'card' }] });
    const { you, dungeon } = choose('card');
    expect(you.binder).toBe(1);
    expect(CARDS.get(run().binder[0]).rarity).toBe('U');
    expect(dungeon.things.find(t => t.kind === 'CHEST').open).toBe(true);
    pass(60, { x: 1.5, y: 1.5 });
    choose('hoard');
  });

  it('let the player out early with nothing', () => {
    build('#######', '#S...X#', '#######', '#E#####');
    expect(pass(30).window).toBeNull();
    pass(30, { x: 3.2, y: 1.5 });
    const { window } = pass(60, { x: 1.5, y: 1.5 });
    expect(window).toMatchObject({ kind: 'stairs', choices: [{ id: 'stay' }, { id: 'out' }] });
    choose('stay');
    expect(pass(30).window).toBeNull();
    pass(30, { x: 3.2, y: 1.5 });
    pass(60, { x: 1.5, y: 1.5 });
    const { gold } = run().you;
    const view = choose('out');
    expect(view.dungeon).toBeUndefined();
    expect(view.you).toMatchObject({ gold, gems: 0, binder: 0 });
    // The way in only opens again after stepping away.
    expect(pass(30).window).toBeNull();
    expect(view.menu[0].id).toBe('place');
  });

  it('have fortune spots that change the next duel or the player\'s life', () => {
    enter();
    expect(here().things.filter(t => t.kind === 'SPOT')).toHaveLength(2);
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      // Out again, for a new one.
      run().dungeon = null;
      build('########', '#S.....#', '########');
      here().things.push({ id: 30, x: 4, y: 1, kind: 'SPOT' });
      delete here().boon;
      run().you.life = 10;
      const view = pass(60, { x: 4.5, y: 1.5 });
      expect(view.window).toBeNull();
      expect(view.dungeon.things.find(t => t.kind === 'SPOT').open).toBe(true);
      seen.add(`${run().you.life} ${here().boon?.hand ?? 0} ${here().boon?.foeLife ?? 0}`);
      expect(news(pass(30, { x: 3.5, y: 1.5 }))).toBe('');
    }
    expect([...seen].sort()).toEqual(['10 -1 0', '10 0 -4', '10 0 4', '10 1 0', '13 0 0', '7 0 0']);
  });

  it('carry what a spot did into one duel', () => {
    enter();
    here().boon = { hand: 1, foeLife: -4 };
    const [foe] = here().foes;
    delete foe.riddle;
    const { window } = meet(foe);
    expect(window.lines).toContain('You start with 1 more card.');
    const { duel } = choose('fight');
    expect([duel.handBonus, window.lines.join(' ').includes(`They have ${duel.opponentLife}.`)]).toEqual([1, true]);
    expect(here().boon).toBeUndefined();
  });

  it('have guards who let the player pass for a right answer, and fight for a wrong one', () => {
    enter();
    const ask = () => {
      const [foe] = here().foes;
      foe.riddle = true;
      const { window } = meet(foe);
      expect(window.choices.map(c => c.id)).toEqual(['answer0', 'answer1', 'answer2', 'fight']);
      expect(new Set(window.choices.map(c => c.label)).size).toBe(4);
      return { window, right: run().page[1].riddle.right };
    };
    const count = here().foes.length;
    const { right } = ask();
    const { gold } = run().you;
    const view = choose(`answer${right}`);
    expect([view.duel, view.dungeon.foes, view.you.gold]).toEqual([null, count - 1, gold]);
    if (!here().foes.length) return;
    const next = ask();
    expect(choose(`answer${(next.right + 1) % 3}`).duel).not.toBeNull();
  });

  it('pay the hoard once nobody is left', () => {
    run().quest = { title: 'Into the Dark', condition: { type: 'dungeons_cleared', target: 1 }, count: 0 };
    enter();
    while (here().foes.length) { meet(here().foes[0]); choose('fight'); finish(true); }
    expect(run().quest.count).toBe(0);
    const exit = here().things.find(t => t.kind === 'EXIT');
    beside(exit);
    const { window } = pass(60, middle(exit));
    expect(window.choices.map(c => c.id)).toEqual(['hoard']);
    const view = choose('hoard');
    expect(view.dungeon).toBeUndefined();
    expect(run()).toMatchObject({ cleared: 1, quest: { count: 1 } });
    expect(view.you.gems).toBeGreaterThan(0);
    expect(run().magics).toHaveLength(1);
    expect(CARDS.get(run().binder.at(-1)).rarity).toBe('R');
  });

  it('are saved with everything in them', () => {
    enter();
    meet(here().foes[0]);
    choose('fight');
    finish(true);
    const copy = createCampaign();
    const { view } = JSON.parse(copy.resume(campaign.save()));
    // The land behind the dungeon comes back too, but only once the player climbs out.
    expect(view).toEqual(JSON.parse(campaign.pass(0, '{}')));
    expect(copy.current().dungeon).toEqual(here());
  });

  it('do not break a save from before they could be walked', () => {
    const old = JSON.parse(campaign.save());
    delete old.state.run.dungeon;
    delete old.state.run.below;
    Object.assign(old.state.run, { outcome: ['descend', { $tile: [3, 3] }, 1], duel: { seed: 1, opponent: 'RED_BURN' } });
    expect(JSON.parse(campaign.resume(JSON.stringify(old))).view.time).toBe(0);
    expect(finish(true)).toMatchObject({ window: null, duel: null });
  });
});
