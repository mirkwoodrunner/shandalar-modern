/**
 * @module-tag engine
 * @module-tag overworld
 */
// Playing for ante in the Godot campaign: docs/SYSTEMS.md, Sections 26, 27.2 and 34.9.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ARCHETYPES, CARD_DB, getCardById } from '../../data/cards.js';
import { createCampaign } from '../campaign.js';
import { CARDS, poolFor } from '../cardPool.js';
import { createDuelFlow } from '../duelFlow.js';
import { createDuelHost } from '../duelHost.js';

describe('@engine @overworld A campaign for ante', () => {
  let campaign;
  beforeEach(() => { campaign = createCampaign(); });
  const start = (setup = {}) => JSON.parse(campaign.start(JSON.stringify({ seed: 7, ante: true, ...setup })));
  const choose = id => JSON.parse(campaign.choose(id));
  const finish = result => JSON.parse(campaign.finishDuel(JSON.stringify({ life: 7, ...result })));
  const run = () => campaign.current();
  const none = { yours: [], theirs: [], gained: [], lost: [] };
  const news = view => view.news.map(n => n.text).join(' ');
  const count = (ids, id) => ids.filter(x => x === id).length;

  function meet() {
    const { player } = campaign.world.current();
    campaign.world.current().safe = 0;
    campaign.world.current().enemies = [{ id: 900, x: player.x, y: player.y, dir: [0, 1], moving: false, goal: null, wait: 99,
      tier: 1, name: 'Hill Giant', archKey: 'RED_BURN', color: 'R', henchman: false }];
    return JSON.parse(campaign.pass(1, '{}'));
  }
  /** Starts a duel for ante and says what the player's own stake is. */
  function fight() { meet(); return choose('fight').duel; }
  const place = kind => campaign.world.current().tiles.flat().find(t => t.structure === kind);
  const lines = view => view.window.lines.join(' ');

  it('is only for those who asked for it', () => {
    expect(start({ ante: undefined }).view.window).toBeNull();
    expect(lines(meet())).not.toMatch(/ante|stake/);
    expect(choose('fight').duel.ante).toBe(false);
    start();
    expect(lines(meet())).toMatch(/You play for ante/);
    expect(choose('fight').duel.ante).toBe(true);
  });

  it('shows both stakes before the duel, and they are the ones it is played for', () => {
    for (const seed of [7, 8, 9]) {
      start({ seed, relics: seed === 8 ? ['focus'] : [] });
      const { cards } = meet().window;
      expect(cards).toEqual([
        { id: 'yours', card: expect.any(String), label: 'Your ante', fixed: true },
        { id: 'theirs', card: expect.any(String), label: 'Their ante', fixed: true },
      ]);
      expect(() => choose('yours')).toThrow('can be chosen');
      const resumed = createCampaign();
      expect(JSON.parse(resumed.resume(campaign.save())).view.window.cards).toEqual(cards);
      const host = createDuelHost();
      const { anteP, anteO } = JSON.parse(host.start(JSON.stringify(choose('fight').duel)));
      host.end();
      expect([anteP.id, anteO.id]).toEqual(cards.map(c => c.card));
    }
    start({ ante: false });
    expect(meet().window.cards).toEqual([]);
  });

  it('gives both stakes back after a draw, but not what has changed hands for good', () => {
    start();
    fight();
    const [mine, lost] = run().deck;
    const [size, life] = [run().deck.length, run().you.life];
    const after = finish({ won: null, ante: { yours: [mine], theirs: ['shivan_dragon'], gained: ['mountain'], lost: [lost] } });
    expect([run().binder, run().deck.length, run().you.life]).toEqual([['mountain'], size - 1, life]);
    expect(news(after)).toContain('Nobody wins.');
  });

  it('gives the winner what the other side staked', () => {
    start();
    fight();
    const { deck } = run();
    const before = [...deck];
    const after = finish({ won: true, ante: { ...none, yours: [deck[0]], theirs: ['shivan_dragon', 'mountain'] } });
    expect(run().deck).toEqual(before);
    expect(run().binder).toEqual(['shivan_dragon', 'mountain']);
    expect(news(after)).toMatch('Yours to keep: Shivan Dragon, Mountain.');
  });

  it('takes a beaten player\'s stake, one copy of it', () => {
    start();
    fight();
    const [id] = run().deck;
    const [size, copies] = [run().deck.length, count(run().deck, id)];
    const after = finish({ won: false, ante: { ...none, yours: [id], theirs: ['shivan_dragon'] } });
    expect(run().deck).toHaveLength(size - 1);
    expect(count(run().deck, id)).toBe(copies - 1);
    expect(run().binder).toEqual([]);
    expect(news(after)).toMatch(`Lost permanently: ${CARDS.get(id).name}.`);
  });

  it('changes owners for good whoever wins', () => {
    for (const won of [true, false]) {
      start();
      run().deck.push('bronze_tablet');
      fight();
      finish({ won, ante: { ...none, gained: ['serra_angel'], lost: ['bronze_tablet'] } });
      expect(run().binder).toEqual(['serra_angel']);
      expect(run().deck).not.toContain('bronze_tablet');
    }
  });

  it('takes nothing for a duel that broke down', () => {
    start();
    fight();
    const { deck } = run();
    const before = [...deck];
    finish({ won: null, life: null });
    expect(run().deck).toEqual(before);
  });

  it('takes nothing where nothing is at stake', () => {
    start();
    run().deck.push('darkpact');
    const town = place('TOWN');
    town.manaLink = 'B';
    town.townData.conquered = true;
    campaign.world.jump(town);
    run().page = ['conquered', town];
    expect(lines(choose('liberate'))).toMatch('This duel isn\'t played for ante. Your ante cards stay out of your deck.');
    const { duel } = choose('fight');
    expect(duel.ante).toBe(false);
    expect(duel.playerDeck).toEqual(run().deck.filter(id => !getCardById(id).anteOnly));
    const before = [...run().deck];
    finish({ won: false, ante: { ...none, yours: [before[0]] } });
    expect(run().deck).toEqual(before);
  });

  it('plays the mages for ante, but not Arzakon', () => {
    start();
    run().page = ['castle', place('CASTLE')];
    choose('challenge');
    expect(choose('fight').duel.ante).toBe(true);
    start();
    run().page = ['arzakon'];
    choose('challenge');
    expect(choose('fight').duel.ante).toBe(false);
  });

  it('is saved, and a save from before it had none', () => {
    start();
    const text = campaign.save();
    campaign.resume(text);
    expect(run().ante).toBe(true);
    campaign.resume(text.replace('"ante":true,', ''));
    expect(run().ante).toBe(false);
  });

  it('hands out ante cards only to those who can use them', () => {
    const ante = CARD_DB.filter(c => c.anteOnly).map(c => c.id);
    expect(poolFor(false).filter(c => c.anteOnly)).toEqual([]);
    expect(poolFor(true).filter(c => c.anteOnly).map(c => c.id)).toEqual(ante);
  });
});

describe('@engine A duel for ante', () => {
  let host;
  let flow;
  let asked;
  let events;
  beforeEach(() => { host = createDuelHost(); flow = createDuelFlow(host); });
  afterEach(() => host.end());

  function untilAsked() {
    events = [];
    do { asked = JSON.parse(flow.next()); events.push(...asked.events); } while (!asked.waiting);
    return asked;
  }
  const act = action => { flow.act(JSON.stringify(action)); return untilAsked(); };
  const now = () => host.current();
  /** A duel in which the player holds these cards, with the mana for them. */
  function begin(hand, { p = {}, o = {} } = {}) {
    flow.begin(JSON.stringify({ seed: 7, playerDeck: [...ARCHETYPES.RED_BURN.deck, ...hand], opponent: 'WHITE_WEENIE', ante: true }));
    untilAsked();
    act({ type: 'keep' });
    const s = now();
    const found = [];
    const rest = [...s.p.hand, ...s.p.lib].filter(c => !(hand.includes(c.id) && !found.some(f => f.id === c.id) && found.push(c)));
    const lands = (id, n) => Array.from({ length: n }, (_, i) => ({ ...CARDS.get(id), iid: `${id}${i}`, controller: 'p', tapped: false, counters: {}, enchantments: [], eotBuffs: [], damage: 0 }));
    const ready = card => ({ ...card, summoningSick: false, tapped: false });
    const permanent = card => /Artifact|Creature/.test(card.type);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: {
      phase: 'MAIN_1', active: 'p',
      p: { ...s.p, hand: found.filter(c => !permanent(c)), lib: rest, bf: [...lands('swamp', 6), ...lands('forest', 3), ...found.filter(permanent).map(ready)], ...p },
      o: { ...s.o, ...o },
    } });
    return untilAsked();
  }
  const cast = (id, more = {}) => {
    const { iid } = [...now().p.hand, ...now().p.bf].find(c => c.id === id);
    return act({ type: 'play', iid, ...more });
  };
  const names = cards => cards.map(c => c.name);

  it('shows both stakes from the start, and no stakes without ante', () => {
    const { view } = begin([]);
    expect(view.ante.yours.map(c => c.iid)).toEqual([now().anteP.iid]);
    expect(view.ante.theirs.map(c => c.iid)).toEqual([now().anteO.iid]);
    flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE' }));
    expect(untilAsked().view.ante).toBeNull();
  });

  it('plays ante cards only for ante', () => {
    const setup = { seed: 7, playerDeck: [...ARCHETYPES.RED_BURN.deck, 'darkpact'], opponent: 'WHITE_WEENIE' };
    expect(() => flow.begin(JSON.stringify(setup))).toThrow(/aren't supported yet: Darkpact/);
    expect(() => flow.begin(JSON.stringify({ ...setup, ante: true }))).not.toThrow();
  });

  it('adds to both stakes with Demonic Attorney', () => {
    begin(['demonic_attorney']);
    const { view } = cast('demonic_attorney');
    expect([view.ante.yours.length, view.ante.theirs.length]).toEqual([2, 2]);
    expect(events.filter(e => e.type === 'ante').map(e => [e.who, e.from, e.card.iid])).toEqual([
      ['p', 'lib', view.ante.yours[1].iid], ['o', 'lib', view.ante.theirs[1].iid],
    ]);
  });

  it('draws seven for a card with Contract from Below', () => {
    begin(['contract_from_below']);
    const { view } = cast('contract_from_below');
    expect(view.ante.yours).toHaveLength(2);
    expect(view.you.hand).toHaveLength(7);
  });

  it('takes a card back out of the ante with Darkpact', () => {
    begin(['darkpact']);
    const [was, next] = [now().anteP, now().p.lib[0]];
    const { waiting } = cast('darkpact');
    expect(waiting.options.map(o => o.label)).toEqual([was.name, 'None']);
    const { view } = act({ type: 'choose', id: was.iid });
    expect(view.ante.yours.map(c => c.iid)).toEqual([next.iid]);
    expect(now().p.lib.some(c => c.iid === was.iid)).toBe(true);
  });

  it('may leave the ante alone with Darkpact', () => {
    begin(['darkpact']);
    const was = now().anteP;
    cast('darkpact');
    expect(act({ type: 'choose', id: '' }).view.ante.yours.map(c => c.iid)).toEqual([was.iid]);
  });

  it('offers Rebirth only when it helps somebody', () => {
    const offered = () => asked.waiting.playable.some(o => now().p.hand.find(c => c.iid === o.iid)?.id === 'rebirth');
    begin(['rebirth']);
    expect(offered()).toBe(false);
    begin(['rebirth'], { p: { life: 3 } });
    expect(offered()).toBe(true);
    const { view } = cast('rebirth');
    expect([view.you.life, view.ante.yours.length, view.ante.theirs.length]).toEqual([20, 2, 1]);
  });

  it('puts Jeweled Bird in the place of everything else staked, once', () => {
    begin(['jeweled_bird', 'demonic_attorney']);
    cast('demonic_attorney');
    const [first, second] = asked.view.ante.yours;
    const bird = now().p.bf.find(c => c.id === 'jeweled_bird');
    const hand = now().p.hand.length;
    const { view } = cast('jeweled_bird');
    expect(view.ante.yours.map(c => c.iid)).toEqual([bird.iid]);
    expect(view.battlefield.some(c => c.iid === bird.iid)).toBe(false);
    expect(view.you.graveyard.map(c => c.iid)).toEqual(expect.arrayContaining([first.iid, second.iid]));
    expect(view.you.hand).toHaveLength(hand + 1);
    expect(events.filter(e => ['leave', 'ante'].includes(e.type)).map(e => [e.type, e.from])).toEqual([['ante', 'bf']]);
  });

  it('trades a permanent for good with Bronze Tablet, unless its owner pays', () => {
    const angel = { ...CARDS.get('serra_angel'), iid: 'angel', controller: 'o', tapped: false, counters: {}, enchantments: [], eotBuffs: [], damage: 0 };
    begin(['bronze_tablet'], { o: { life: 9, bf: [angel, { ...angel, iid: 'token', isToken: true }] } });
    const { iid } = now().p.bf.find(c => c.id === 'bronze_tablet');
    expect(asked.waiting.playable.find(o => o.iid === iid).targets).toEqual(['angel']);
    let { view } = cast('bronze_tablet', { target: 'angel' });
    expect([names(view.ante.gained), names(view.ante.lost)]).toEqual([['Serra Angel'], ['Bronze Tablet']]);
    begin(['bronze_tablet'], { o: { life: 20, bf: [angel] } });
    ({ view } = cast('bronze_tablet', { target: 'angel' }));
    expect([view.opponent.life, view.ante.gained, view.ante.lost]).toEqual([10, [], []]);
  });

  it('trades itself for a card from their hand with Tempest Efreet, which can then be played', () => {
    const lion = { ...CARDS.get('savannah_lions'), iid: 'lion', controller: 'o', counters: {}, enchantments: [], eotBuffs: [], damage: 0 };
    begin(['tempest_efreet'], { o: { life: 9, hand: [lion] } });
    let { view } = cast('tempest_efreet');
    expect([names(view.ante.gained), names(view.ante.lost)]).toEqual([['Savannah Lions'], ['Tempest Efreet']]);
    expect(events).toContainEqual(expect.objectContaining({ type: 'draw', who: 'p', iid: 'lion', from: 'hand' }));
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...now().p, mana: { ...now().p.mana, W: 1 } } } });
    untilAsked();
    ({ view } = act({ type: 'play', iid: 'lion' }));
    expect(view.battlefield.find(c => c.iid === 'lion')).toMatchObject({ controller: 'p' });
  });
});
