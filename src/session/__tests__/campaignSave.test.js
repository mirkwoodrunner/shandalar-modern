/**
 * @module-tag engine
 * @module-tag overworld
 */
// A saved campaign goes on as if nothing had happened. docs/SYSTEMS.md, Section 34.7.

import { beforeEach, describe, expect, it } from 'vitest';
import { createCampaign } from '../campaign.js';
import { FORMAT } from '../campaignSave.js';
import { SAFE_START } from '../overworld.js';
import { createSeededRandom } from '../seededRandom.js';

let campaign;
beforeEach(() => { campaign = createCampaign(); campaign.start('{"seed":7,"color":"G"}'); });

const reload = text => { const copy = createCampaign(); return { copy, map: JSON.parse(copy.resume(text)) }; };
const world = c => c.world.current();
const of = kind => world(campaign).tiles.flat().filter(t => t.structure === kind);
/** What loading does to a traveller: stand still, and have a moment before the enemies move. */
const settle = c => {
  Object.assign(world(c), { goal: null, route: [], safe: SAFE_START });
  world(c).player.moving = false;
};
function visit(tile) {
  world(campaign).enemies = [];
  campaign.world.jump(tile);
  world(campaign).visited = null;
  return JSON.parse(campaign.pass(1, '{}'));
}

describe('@engine @overworld Campaign save', () => {
  it('brings back the land, what the player has seen of it, and what they own', () => {
    campaign.pass(1, '{"x":40,"y":20}');
    const { you, time } = JSON.parse(campaign.pass(200, '{}'));
    const { map } = reload(campaign.save());
    expect(map.places).toEqual(JSON.parse(JSON.stringify(campaign.world.map().places)));
    expect(map.terrain).toEqual(campaign.world.map().terrain);
    expect(map.deck).toEqual(campaign.current().deck);
    expect(map.view.you).toEqual(you);
    expect(map.view.opened).toHaveLength(world(campaign).opened.size);
    expect(map.view.time).toBe(time);
  });

  // Twins get the same answers from the player. One is saved and loaded all the time.
  it.each([1, 2])('changes nothing about what happens next, journey %i', seed => {
    const input = createSeededRandom(seed);
    const roll = n => Math.floor(input() * n);
    let twin = createCampaign();
    const start = JSON.stringify({ seed, color: 'WU'[seed - 1] });
    let view = JSON.parse(campaign.start(start));
    const { places } = view;
    view = view.view;
    twin.start(start);
    const both = (name, ...args) => {
      const [a, b] = [campaign[name](...args), twin[name](...args)];
      expect(b).toBe(a);
      view = JSON.parse(a);
    };
    const kinds = new Set();
    for (let i = 0; i < 200 && !view.over; i++) {
      if (i % 40 === 0) for (const c of [campaign, twin]) { const { you } = c.current(); you.gold += 200; you.gems += 2; }
      if (i % 7 === 0) {
        const text = twin.save();
        twin = reload(text).copy;
        settle(campaign);
        expect(twin.save()).toBe(campaign.save());
      }
      if (view.duel) { kinds.add('duel'); both('finishDuel', JSON.stringify({ won: input() < 0.8, life: 1 + roll(20) })); continue; }
      if (view.window) {
        kinds.add(view.window.kind);
        const open = [...view.window.choices, ...view.window.cards ?? []].filter(c => !c.off && !c.fixed);
        both('choose', open[roll(open.length)].id);
        continue;
      }
      if (input() < 0.05) { both('open', view.menu[roll(view.menu.length)].id); continue; }
      const to = places[roll(places.length)];
      both('pass', 1 + roll(60), JSON.stringify(view.goal ? {} : { x: to.x + 0.5, y: to.y + 0.5 }));
    }
    expect(kinds.size).toBeGreaterThan(3);
  }, 20000);

  it('keeps a duel that has been accepted, and what is at stake in it', () => {
    visit(of('CASTLE').find(t => t.castleData.color === 'R'));
    campaign.choose('challenge');
    const { duel } = JSON.parse(campaign.choose('fight'));
    const { copy, map } = reload(campaign.save());
    expect(map.view.duel).toEqual(duel);
    const after = JSON.parse(copy.finishDuel('{"won":true,"life":3}'));
    expect(after.window.title).toBe('Karag is defeated');
    expect(after.you.life).toBe(3);
    expect(copy.current().relics).toEqual(['focus']);
  });

  it('keeps an attack on a town, and its clock', () => {
    for (let i = 0; i < 400 && !campaign.current().over; i++) {
      world(campaign).enemies = [];
      const view = JSON.parse(campaign.pass(30, '{}'));
      if (view.attacks.length) {
        expect(reload(campaign.save()).map.view.attacks).toEqual(view.attacks);
        return;
      }
    }
    throw new Error('Nobody attacked.');
  });

  it('reads a save from before there was a chronicle, a score or stakes to see', () => {
    visit(of('CASTLE').find(t => t.castleData.color === 'R'));
    campaign.choose('challenge');
    const save = JSON.parse(campaign.save());
    const { run } = save.state;
    for (const part of ['chronicle', 'seized', 'best']) delete run[part];
    delete run.page[1].seed;
    run.links.U = 2;
    const { copy, map } = reload(JSON.stringify(save));
    expect(map.view.window.cards).toEqual([]);
    expect(Number.isInteger(JSON.parse(copy.choose('fight')).duel.seed)).toBe(true);
    expect(copy.current()).toMatchObject({ seized: 2, chronicle: [{ text: 'You fight Karag.' }] });
  });

  it('refuses what it can not read, before anything has changed', () => {
    const good = campaign.save();
    const bad = [
      '', '{}', good.slice(0, 5000), good.replace(`"format":${FORMAT}`, '"format":0'),
      good.replace('"deck":["', '"deck":["no_such_card","'),
    ];
    for (const text of bad) expect(() => campaign.resume(text)).toThrow();
    expect(campaign.save()).toBe(good);
  });

  it('never lets something slip in that would get lost', () => {
    campaign.current().page = [() => {}];
    expect(() => campaign.save()).toThrow('can not be saved');
  });
});
