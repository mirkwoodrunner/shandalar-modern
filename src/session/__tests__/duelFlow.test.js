/**
 * @module-tag engine
 */
// The duel as a player meets it: what gets asked, what gets offered, and what
// the host is told happened.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeCreature, makeLand, makeSpell } from '../../engine/__tests__/_factory.js';
import { ARCHETYPES, CARD_DB, getCardById } from '../../data/cards.js';
import { createDuelHost } from '../duelHost.js';
import { createDuelFlow } from '../duelFlow.js';
import { canSpare } from '../../engine/aiCards.js';
import { planPayment } from '../mana.js';

let host;
let flow;
const SETUP = { seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE' };

const parse = json => JSON.parse(json);
const act = action => parse(flow.act(JSON.stringify(action)));
/** Plays on until the duel asks something. Returns that step with every event since. */
function untilAsked() {
  const events = [];
  for (;;) {
    const step = parse(flow.next());
    events.push(...step.events);
    if (step.waiting) return { ...step, events };
  }
}
/** Puts the duel in a set position, the way the sandbox does. */
function position({ p = {}, o = {}, ...rest }) {
  const s = host.current();
  host.apply({
    type: 'DEBUG_SET_ACTIVE',
    patch: { ...rest, p: { ...s.p, ...p }, o: { ...s.o, ...o } },
  });
}
const mine = (iid, over = {}) => makeCreature(iid, { controller: 'p', summoningSick: false, ...over });
const theirs = (iid, over = {}) => makeCreature(iid, { controller: 'o', summoningSick: false, ...over });
const mountains = n => Array.from({ length: n }, (_, i) =>
  makeLand(`m${i}`, { controller: 'p', name: 'Mountain', subtype: 'Basic Mountain', produces: ['R'], tapped: false }));
const bolt = makeSpell('bolt', { name: 'Lightning Bolt', type: 'Instant', color: 'R', cost: 'R', cmc: 1, effect: 'damage3' });

beforeEach(() => {
  host = createDuelHost();
  flow = createDuelFlow(host);
  flow.begin(JSON.stringify(SETUP));
  untilAsked();
  act({ type: 'keep' });
});
afterEach(() => host.end());

describe('@engine Duel flow', () => {
  describe('a round of priority for each thing on the stack', () => {
    const bolts = ['a', 'b', 'c'].map(iid => ({ ...bolt, iid, controller: 'p' }));
    const reply = more => expect.objectContaining({ kind: 'reply', ...more });
    const life = () => host.current().o.life;
    const begin = lands => {
      position({ phase: 'MAIN_1', active: 'p', stack: [], p: { bf: mountains(lands), hand: bolts }, o: { bf: [], hand: [], life: 20 } });
      untilAsked();
      act({ type: 'play', iid: 'a', target: 'o', hold: true });
      expect(untilAsked().waiting).toEqual(reply({ held: true }));
      act({ type: 'play', iid: 'b', target: 'o', hold: true });
      untilAsked();
      act({ type: 'pass' });
      return untilAsked().waiting;
    };

    it('resolves one, and lets the player add to the rest', () => {
      expect([begin(3), life()]).toEqual([reply({ round: true }), 17]);
      act({ type: 'play', iid: 'c', target: 'o', hold: true });
      expect([untilAsked().waiting, life()]).toEqual([reply({ held: true }), 17]);
      act({ type: 'pass' });
      // The mana is gone, so there is nothing left to add.
      expect([untilAsked().waiting.kind, life()]).toEqual(['main', 11]);
    });

    it('puts a creature on the battlefield before Soul Warden triggers, and lets the player answer with it there', () => {
      const known = (id, iid) => ({ ...getCardById(id), iid, controller: 'p', tapped: false, damage: 0, counters: {}, enchantments: [], eotBuffs: [] });
      position({ phase: 'MAIN_1', active: 'p', stack: [], p: { bf: [...mountains(3), known('soul_warden', 'w')], hand: [known('mogg_fanatic', 'f'), bolts[0]], life: 20 }, o: { bf: [], hand: [], life: 20 } });
      untilAsked();
      const played = act({ type: 'play', iid: 'f' });
      const { events, waiting, view } = untilAsked();
      expect([...played.events, ...events].filter(e => ['cast', 'resolve'].includes(e.type)).map(e => [e.type, e.item.card.name])).toEqual([['cast', 'Mogg Fanatic'], ['resolve', 'Mogg Fanatic'], ['cast', 'Soul Warden']]);
      expect([waiting, waiting.playable.map(c => c.iid).sort(), view.you.life]).toEqual([reply({ round: true }), ['a', 'f'], 20]);
      act({ type: 'pass' });
      expect([untilAsked().waiting.kind, host.current().p.life]).toEqual(['main', 21]);
    });

    it('resolves the next one when the player adds nothing', () => {
      begin(3);
      act({ type: 'pass' });
      expect([untilAsked().waiting.kind, life()]).toEqual(['main', 14]);
    });
  });

  describe('the AI regenerates its creatures', () => {
    const skeletons = theirs('skeletons', { name: 'Drudge Skeletons', power: 1, toughness: 1, activated: { cost: 'B', effect: 'regenerate' } });
    const swamp = makeLand('swamp', { controller: 'o', name: 'Swamp', subtype: 'Basic Swamp', produces: ['B'], tapped: false });
    it('after a block', () => {
      position({ phase: 'MAIN_1', active: 'p', stack: [], p: { bf: [mine('ogre', { power: 3, toughness: 3 })], hand: [] }, o: { bf: [skeletons, swamp], hand: [] } });
      untilAsked();
      act({ type: 'toCombat' });
      untilAsked();
      act({ type: 'attack', iids: ['ogre'] });
      const { view } = untilAsked();
      // It blocked, was destroyed, and is tapped instead.
      expect([view.phase, ...['skeletons', 'swamp'].map(iid => view.battlefield.find(c => c.iid === iid)?.tapped)]).toEqual(['MAIN_2', true, true]);
    });
  });

  it('stops after first strike damage, so that a survivor can still be bolted', () => {
    const wurm = theirs('wurm', { name: 'Wurm', power: 3, toughness: 4 });
    position({ phase: 'MAIN_1', active: 'p', stack: [], p: { bf: [mine('knight', { keywords: ['FIRST_STRIKE'] }), ...mountains(1)], hand: [{ ...bolt, controller: 'p' }] }, o: { bf: [wurm], hand: [] } });
    untilAsked();
    act({ type: 'toCombat' });
    untilAsked();
    act({ type: 'attack', iids: ['knight'] });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'COMBAT_AFTER_BLOCKERS', blockers: { wurm: 'knight' }, priorityWindow: false, o: { ...host.current().o, bf: [{ ...wurm, blocking: 'knight' }] } } });
    let asked = untilAsked();
    while (asked.waiting.kind === 'reply' && asked.view.phase === 'COMBAT_AFTER_BLOCKERS') { act({ type: 'pass' }); asked = untilAsked(); }
    expect([asked.waiting.kind, asked.view.phase, host.current().o.bf[0].damage]).toEqual(['reply', 'COMBAT_DAMAGE', 2]);
    expect(asked.waiting.playable.map(o => o.iid)).toContain('bolt');
  });

  describe('artifacts that stay tapped', () => {
    const card = (id, over) => ({ ...CARD_DB.find(c => c.id === id), iid: id, controller: 'p', tapped: true, summoningSick: false, counters: {}, enchantments: [], ...over });
    const upkeep = lands => {
      untilAsked();
      position({ phase: 'END', active: 'o', p: { bf: [card('mana_vault'), ...mountains(lands)], hand: [] }, o: { bf: [], hand: [] } });
      return untilAsked();
    };
    const vault = view => view.battlefield.find(c => c.iid === 'mana_vault');

    it('offers to untap Mana Vault in the upkeep, and pays for it', () => {
      const asked = upkeep(4);
      expect(asked.waiting).toMatchObject({ kind: 'choice', title: 'You may untap Mana Vault' });
      act({ type: 'choose', id: 'PAY' });
      const { view, waiting } = untilAsked();
      expect(waiting.kind).toBe('main');
      expect(vault(view).tapped).toBe(false);
      expect(view.you.life).toBe(asked.view.you.life);
    });

    it('does not ask when the player cannot pay', () => {
      const { view, waiting } = upkeep(3);
      expect(waiting.kind).toBe('main');
      expect(vault(view).tapped).toBe(true);
    });

    it('lets the player untap Basalt Monolith with three mana', () => {
      untilAsked();
      position({ phase: 'MAIN_1', active: 'p', p: { bf: [card('basalt_monolith'), ...mountains(3)], hand: [] }, o: { bf: [], hand: [] } });
      const offer = () => untilAsked().waiting.playable.find(o => o.iid === 'basalt_monolith');
      flow.act(JSON.stringify({ type: 'endTurn' }));
      position({ phase: 'MAIN_1', active: 'p' });
      expect(offer()).toMatchObject({ kind: 'ability' });
      act({ type: 'play', iid: 'basalt_monolith' });
      expect(host.current().p.bf.find(c => c.iid === 'basalt_monolith').tapped).toBe(false);
      expect(offer()).toMatchObject({ kind: 'mana' });
    });
  });

  it('asks about the opening hand first, then the main phase', () => {
    flow.begin(JSON.stringify(SETUP));
    expect(untilAsked().waiting.kind).toBe('mulligan');
    expect(act({ type: 'mulligan' }).events.filter(e => e.type === 'draw').length).toBeGreaterThan(0);
    untilAsked();
    act({ type: 'keep' });
    expect(untilAsked().waiting.kind).toBe('main');
  });

  it('refuses a deck with cards it cannot offer', () => {
    expect(() => flow.begin(JSON.stringify({ ...SETUP, playerDeck: [...ARCHETYPES.RED_BURN.deck, 'darkpact'] })))
      .toThrow(/aren't supported yet/);
  });

  it("never shows the opponent's hand", () => {
    const { view } = untilAsked();
    expect(view.opponent.hand.every(c => typeof c === 'string')).toBe(true);
  });

  it('lets the player tap by hand, take it back, and pay for a spell that way', () => {
    position({ p: { hand: [bolt], bf: mountains(2) }, o: { hand: [] } });
    expect(untilAsked().waiting.taps).toEqual(['m0', 'm1']);
    act({ type: 'tap', iid: 'm0' });
    const tapped = untilAsked();
    expect([tapped.view.you.mana, tapped.waiting.canUntap]).toEqual(['R', true]);
    act({ type: 'untap' });
    expect(untilAsked().view.you.mana).toBe('');
    // With tapping by hand, nothing is tapped for the spell.
    act({ type: 'play', iid: 'bolt', target: 'o', manual: true });
    expect(untilAsked().waiting).toMatchObject({ kind: 'pay', taps: ['m0', 'm1'] });
    act({ type: 'tap', iid: 'm1' });
    expect(untilAsked().view.opponent.life).toBe(17);
  });

  it('says which abilities Slivers have given each other, and themselves', () => {
    const real = id => mine(id, { ...getCardById(id), counters: {}, enchantments: [], eotBuffs: [] });
    const clot = real('clot_sliver');
    const regenerate = { ...clot.lordSideAbility, fromLord: true };
    position({ p: { bf: [{ ...clot, activatedAbilities: [regenerate] }, real('muscle_sliver')], hand: [] }, o: { hand: [] } });
    const shown = untilAsked().view.battlefield.find(c => c.iid === 'clot_sliver');
    expect(shown.mods).toEqual(['Muscle Sliver: +1/+1', 'Clot Sliver: {2}: Regenerate this permanent']);
    expect(untilAsked().view.battlefield.find(c => c.iid === 'muscle_sliver').mods).toEqual(['Muscle Sliver: +1/+1']);
  });

  it('says what changes a creature from what is printed on it', () => {
    const real = (id, iid) => mine(iid, { ...CARD_DB.find(c => c.id === id), counters: {}, enchantments: [], eotBuffs: [] });
    const raiders = { ...real('monss_goblin_raiders', 'raiders'), counters: { P1P1: 2 }, eotBuffs: [{ power: 3, toughness: 3 }] };
    position({ p: { bf: [real('goblin_king', 'king'), raiders], hand: [] }, o: { hand: [] } });
    const shown = untilAsked().view.battlefield.find(c => c.iid === 'raiders');
    expect([shown.power, shown.counters]).toEqual([7, '+1/+1 x2']);
    expect(shown.mods).toEqual(['2 +1/+1 counters', 'Goblin King: +1/+1, mountainwalk', 'Until end of turn: +3/+3']);
  });

  it('says who hit the player, when an attacker tramples over its blocker', () => {
    const beast = mine('beast', { name: 'War Mammoth', power: 5, toughness: 5, keywords: ['TRAMPLE'] });
    position({ phase: 'MAIN_1', active: 'p', stack: [], p: { bf: [beast], hand: [] }, o: { bf: [theirs('wall', { power: 0, toughness: 2 })], hand: [], life: 2 } });
    untilAsked();
    act({ type: 'toCombat' });
    untilAsked();
    const events = [...act({ type: 'attack', iids: ['beast'] }).events];
    for (let step = untilAsked(), i = 0; i < 6; i++) {
      events.push(...step.events);
      const { kind } = step.waiting;
      if (kind === 'damage') events.push(...act({ type: 'divide', shares: step.waiting.start }).events);
      else break;
      step = untilAsked();
    }
    const hits = events.filter(e => e.type === 'hit');
    expect(hits.map(h => [h.source, h.target, h.combat])).toEqual(expect.arrayContaining([['beast', 'wall', true], ['beast', 'o', true]]));
  });

  it('pays for a spell by tapping only the lands it needs', () => {
    position({ p: { hand: [bolt], bf: mountains(3) }, o: { hand: [] } });
    const { waiting } = untilAsked();
    expect(waiting.playable).toEqual([{ iid: 'bolt', kind: 'spell', targets: ['o', 'p'], maxX: null, pays: [['m0']] }]);
    const { events } = act({ type: 'play', iid: 'bolt', target: 'o' });
    expect(events.find(e => e.type === 'tap').iids).toHaveLength(1);
    const after = untilAsked();
    expect(after.events).toContainEqual(expect.objectContaining({ type: 'hit', source: 'bolt', target: 'o', amount: 3 }));
    expect(after.view.opponent.life).toBe(17);
  });

  it('shows the damage on a creature the spell killed', () => {
    position({ p: { hand: [bolt], bf: mountains(1) }, o: { hand: [], bf: [theirs('bear', { power: 2, toughness: 2 })] } });
    untilAsked();
    act({ type: 'play', iid: 'bolt', target: 'bear' });
    const { events } = untilAsked();
    expect(events).toContainEqual(expect.objectContaining({ type: 'hit', target: 'bear', amount: 3 }));
    expect(events).toContainEqual({ type: 'leave', left: [{ iid: 'bear', who: 'o', to: 'gy' }] });
  });

  it('offers X up to what the lands can pay, and holds the player to it', () => {
    const fireball = makeSpell('ball', { name: 'Fireball', type: 'Sorcery', color: 'R', cost: 'XR', cmc: 1, effect: 'damageX' });
    position({ p: { hand: [fireball], bf: mountains(4) }, o: { hand: [] } });
    expect(untilAsked().waiting.playable[0].maxX).toBe(3);
    expect(() => act({ type: 'play', iid: 'ball', target: 'o', x: 4 })).toThrow(/X must be/);
    act({ type: 'play', iid: 'ball', target: 'o', x: 3 });
    expect(untilAsked().view.opponent.life).toBe(17);
  });

  it('aims Fireball at a creature and shows the damage', () => {
    const fireball = makeSpell('ball', { name: 'Fireball', type: 'Sorcery', color: 'R', cost: 'XR', cmc: 1, effect: 'damageX' });
    position({ p: { hand: [fireball], bf: mountains(4) }, o: { hand: [], bf: [theirs('bear', { power: 2, toughness: 2 })] } });
    expect(untilAsked().waiting.playable[0].targets).toEqual(['o', 'p', 'bear']);
    act({ type: 'play', iid: 'ball', target: 'bear', x: 2 });
    const { events, view } = untilAsked();
    expect(events).toContainEqual(expect.objectContaining({ type: 'hit', source: 'ball', target: 'bear', amount: 2 }));
    expect(view.opponent.life).toBe(20);
  });

  it('lets the player choose what Animate Dead brings back, from either graveyard', () => {
    const swamps = [1, 2].map(n => makeLand(`s${n}`, { controller: 'p', name: 'Swamp', produces: ['B'], tapped: false }));
    const animate = { ...CARD_DB.find(c => c.id === 'animate_dead'), iid: 'animate', controller: 'p' };
    position({ p: { hand: [animate], bf: swamps, gy: [mine('own'), bolt] }, o: { hand: [], gy: [theirs('first'), theirs('last')] } });
    expect(untilAsked().waiting.playable[0].targets).toEqual(['first', 'last', 'own']);
    act({ type: 'play', iid: 'animate', target: 'first' });
    expect(untilAsked().view.battlefield).toContainEqual(expect.objectContaining({ iid: 'first', controller: 'p' }));
  });

  it('has the AI block when the player attacks', () => {
    position({ p: { hand: [], bf: [mine('small', { power: 2, toughness: 2 })] }, o: { hand: [], bf: [theirs('big', { power: 6, toughness: 6 })] } });
    expect(untilAsked().waiting.canAttack).toBe(true);
    act({ type: 'toCombat' });
    expect(untilAsked().waiting).toEqual({ kind: 'attack', attackers: ['small'] });
    act({ type: 'attack', iids: ['small'] });
    const { events, view } = untilAsked();
    expect(events).toContainEqual({ type: 'block', blocks: { big: ['small'] } });
    expect(events.filter(e => e.type === 'hit').map(e => [e.source, e.target]).sort()).toEqual([['big', 'small'], ['small', 'big']]);
    expect(view.opponent.life).toBe(20);
  });

  it('asks for blocks only when a creature could block, and reports unblocked damage by attacker', () => {
    const attack = { active: 'o', phase: 'COMBAT_ATTACKERS', attackers: [], blockers: {} };
    position({ ...attack, p: { hand: [], bf: [mine('guard')] }, o: { hand: [], bf: [theirs('ogre', { power: 5, toughness: 5 })] } });
    const asked = untilAsked();
    expect(asked.waiting).toEqual({ kind: 'block', blocks: { guard: ['ogre'] } });
    act({ type: 'block', blocks: {} });
    const { events, view } = untilAsked();
    expect(events).toContainEqual(expect.objectContaining({ type: 'hit', source: 'ogre', target: 'p', amount: 5, combat: true }));
    expect(view.you.life).toBe(15);
  });

  it('offers a pump after blocks and shows the creature growing', () => {
    const dragon = mine('dragon', { name: 'Shivan Dragon', color: 'R', power: 5, toughness: 5, keywords: ['FLYING'], activated: { cost: 'R', effect: 'pumpPower' } });
    position({ p: { hand: [], bf: [dragon, ...mountains(2)] }, o: { hand: [], bf: [] } });
    untilAsked();
    act({ type: 'toCombat' });
    untilAsked();
    act({ type: 'attack', iids: ['dragon'] });
    expect(untilAsked().waiting).toEqual({ kind: 'reply', playable: [{ iid: 'dragon', kind: 'ability', targets: null }], taps: ['m0', 'm1'] });
    act({ type: 'play', iid: 'dragon' });
    const pumped = untilAsked();
    expect(pumped.events).toContainEqual(expect.objectContaining({ type: 'stats', iid: 'dragon', power: 6, up: true }));
    act({ type: 'pass' });
    expect(untilAsked().view.opponent.life).toBe(14);
  });

  describe('found by playing, 2026-12-23', () => {
    const real = (id, controller = 'p', over = {}) => {
      const card = CARD_DB.find(c => c.id === id);
      return { ...card, iid: id, controller, tapped: false, summoningSick: false, damage: 0, counters: { ...(card.etbCounters ?? {}) }, enchantments: [], eotBuffs: [], ...over };
    };
    const lands = (id, n, controller = 'p') => Array.from({ length: n }, (_, i) => real(id, controller, { iid: `${controller}-${id}${i}` }));
    const seen = (view, iid) => view.battlefield.find(c => c.iid === iid);
    const start = (p, o = {}, rest = {}) => {
      untilAsked();
      position({ p: { hand: [], bf: [], ...p }, o: { hand: [], bf: [], ...o }, ...rest });
      return untilAsked();
    };

    it('shows which creature an Aura is on, and offers the ability of the Aura', () => {
      start({ hand: [real('blessing')], bf: [real('white_knight'), ...lands('plains', 4)] });
      act({ type: 'play', iid: 'blessing', target: 'white_knight' });
      const { view, waiting } = untilAsked();
      expect(seen(view, 'blessing').attachedTo).toBe('white_knight');
      expect(seen(view, 'white_knight').attachedTo).toBeNull();
      expect(waiting.playable).toContainEqual({ iid: 'blessing', kind: 'ability', targets: null });
      act({ type: 'play', iid: 'blessing' });
      expect(seen(untilAsked().view, 'white_knight')).toMatchObject({ power: 3, toughness: 3 });
    });

    it('lets the AI raise the damage of its own Lightning Bolt before it resolves', () => {
      start({ life: 4 }, { hand: [real('lightning_bolt', 'o'), { ...getCardById('numerical_hack'), iid: 'hack', controller: 'o' }], bf: [...lands('mountain', 1, 'o'), ...lands('island', 1, 'o')] }, { active: 'o', phase: 'MAIN_1' });
      expect(host.current().over).toMatchObject({ winner: 'o' });
    });

    it('asks which card Disrupting Scepter takes', () => {
      const asked = start({ hand: [real('plains'), real('white_knight')] }, { bf: [real('disrupting_scepter', 'o'), ...lands('swamp', 3, 'o')] }, { active: 'o', phase: 'MAIN_1' });
      expect(asked.waiting).toEqual({ kind: 'discard', count: 1, title: 'Disrupting Scepter' });
      act({ type: 'discard', iids: ['plains'] });
      expect(untilAsked().view.you.hand.map(c => c.id)).toContain('white_knight');
    });

    it('asks what Balance takes, one land at a time', () => {
      const asked = start({ bf: lands('plains', 4) }, { hand: [real('balance', 'o')], bf: lands('plains', 2, 'o') }, { active: 'o', phase: 'MAIN_1' });
      expect(asked.waiting).toMatchObject({ kind: 'choice', title: 'Balance: sacrifice a land, 2 to go' });
      act({ type: 'choose', id: 'p-plains0' });
      expect(untilAsked().waiting.title).toBe('Balance: sacrifice a land, 1 to go');
      act({ type: 'choose', id: 'p-plains2' });
      expect(untilAsked().view.battlefield.filter(c => c.controller === 'p' && c.land).map(c => c.iid)).toEqual(expect.arrayContaining(['p-plains1', 'p-plains3']));
    });

    it('asks for a reply to Shatter, and regenerating saves Living Wall', () => {
      const asked = start({ bf: [real('living_wall'), ...lands('plains', 1)] }, { hand: [real('shatter', 'o')], bf: lands('mountain', 2, 'o') }, { active: 'o', phase: 'MAIN_1' });
      expect(asked.waiting).toMatchObject({ kind: 'reply', playable: [{ iid: 'living_wall', kind: 'ability' }] });
      act({ type: 'play', iid: 'living_wall' });
      expect(seen(untilAsked().view, 'living_wall')).toBeDefined();
    });

    it('offers to wind up Clockwork Beast in the upkeep, only by what it has lost', () => {
      const upkeep = counters => start({ bf: [real('clockwork_beast', 'p', { counters: { P1P0: counters } }), ...lands('plains', 4)] }, {}, { active: 'p', phase: 'UPKEEP' });
      const asked = upkeep(4);
      expect(asked.waiting).toMatchObject({ kind: 'reply', playable: [{ iid: 'clockwork_beast', maxX: 3 }] });
      act({ type: 'play', iid: 'clockwork_beast', x: 2 });
      const { view, waiting } = untilAsked();
      expect(waiting.kind).toBe('main');
      expect(seen(view, 'clockwork_beast')).toMatchObject({ power: 6, tapped: true });
    });

    describe('bands', () => {
      const attackWith = iids => {
        start({ bf: [real('benalish_hero'), real('mesa_pegasus'), real('hill_giant'), real('savannah_lions')] }, { bf: [real('scryb_sprites', 'o', { tapped: true })] });
        act({ type: 'toCombat' });
        untilAsked();
        act({ type: 'attack', iids });
        return untilAsked();
      };

      it('asks once the attackers are declared, and shows the band', () => {
        const { waiting } = attackWith(['benalish_hero', 'hill_giant', 'savannah_lions']);
        expect(waiting).toEqual({ kind: 'band', attackers: ['benalish_hero', 'hill_giant', 'savannah_lions'], banding: ['benalish_hero'] });
        act({ type: 'band', iids: ['benalish_hero', 'hill_giant'] });
        const bands = host.current().p.bf.filter(c => c.bandId);
        expect(bands.map(c => c.iid)).toEqual(['benalish_hero', 'hill_giant']);
        expect(new Set(bands.map(c => c.bandId)).size).toBe(1);
        expect(host.current().phase).not.toBe('COMBAT_ATTACKERS');
      });

      it('asks again while another band is possible, and an empty answer ends it', () => {
        attackWith(['benalish_hero', 'mesa_pegasus', 'hill_giant', 'savannah_lions']);
        act({ type: 'band', iids: ['benalish_hero', 'hill_giant'] });
        expect(untilAsked().waiting).toMatchObject({ kind: 'band', banding: ['mesa_pegasus'] });
        act({ type: 'band', iids: [] });
        expect(untilAsked().waiting.kind).not.toBe('band');
      });

      it('refuses two members without banding, and never asks without any', () => {
        attackWith(['benalish_hero', 'hill_giant', 'savannah_lions']);
        expect(() => act({ type: 'band', iids: ['benalish_hero', 'hill_giant', 'savannah_lions'] })).toThrow('only one');
        act({ type: 'band', iids: [] });
      });

      it('the player chooses how much each of the band takes from what blocks it', () => {
        start({ bf: [real('benalish_hero'), real('hill_giant')], life: 20 }, { bf: [real('craw_wurm', 'o')] });
        act({ type: 'toCombat' });
        untilAsked();
        act({ type: 'attack', iids: ['benalish_hero', 'hill_giant'] });
        untilAsked();
        act({ type: 'band', iids: ['benalish_hero', 'hill_giant'] });
        const s = host.current();
        position({ phase: 'COMBAT_AFTER_BLOCKERS', blockers: { craw_wurm: 'hill_giant' }, o: { ...s.o, bf: s.o.bf.map(c => ({ ...c, blocking: 'hill_giant' })) } });
        let { waiting } = untilAsked();
        while (waiting.kind === 'reply') { act({ type: 'pass' }); ({ waiting } = untilAsked()); }
        expect(waiting).toEqual({ kind: 'damage', source: 'craw_wurm', damage: 6, recipients: [{ iid: 'benalish_hero', lethal: 1 }, { iid: 'hill_giant', lethal: 3 }], start: null });
        expect(() => act({ type: 'divide', shares: { benalish_hero: 5, hill_giant: 0 } })).toThrow('All of the damage');
        act({ type: 'divide', shares: { benalish_hero: 6, hill_giant: 0 } });
        expect(host.current().p.bf.map(c => [c.iid, c.damage])).toEqual([['hill_giant', 0]]);
        expect(host.current().o.bf).toEqual([]);
      });

      it('and what an attacker of theirs with trample deals to two blockers and the opponent', () => {
        start({ bf: [real('war_mammoth')] }, { bf: [real('scryb_sprites', 'o'), real('merfolk_of_the_pearl_trident', 'o')] });
        act({ type: 'toCombat' });
        untilAsked();
        act({ type: 'attack', iids: ['war_mammoth'] });
        const s = host.current();
        position({ phase: 'COMBAT_AFTER_BLOCKERS', blockers: { scryb_sprites: 'war_mammoth', merfolk_of_the_pearl_trident: 'war_mammoth' }, o: { ...s.o, bf: s.o.bf.map(c => ({ ...c, blocking: 'war_mammoth' })) } });
        let { waiting } = untilAsked();
        while (waiting.kind === 'reply') { act({ type: 'pass' }); ({ waiting } = untilAsked()); }
        expect(waiting).toMatchObject({ kind: 'damage', source: 'war_mammoth', damage: 3, start: { o: 1 } });
        expect(waiting.recipients.at(-1)).toEqual({ iid: 'o', lethal: s.o.life, player: true });
        act({ type: 'divide', shares: waiting.start });
        expect([host.current().o.life, host.current().o.bf]).toEqual([s.o.life - 1, []]);
      });

      it('never asks when no attacker has banding', () => {
        expect(attackWith(['hill_giant', 'savannah_lions']).waiting.kind).not.toBe('band');
      });
    });
  });

  describe('cards from outside the ready-made decks', () => {
    const real = (id, over) => ({ ...CARD_DB.find(c => c.id === id), iid: id, controller: 'p', tapped: false, summoningSick: false, counters: {}, enchantments: [], eotBuffs: [], damage: 0, ...over });
    const upkeep = bf => {
      untilAsked();
      position({ phase: 'END', active: 'o', p: { bf, hand: [] }, o: { bf: [], hand: [] } });
      return untilAsked();
    };
    const islands = n => Array.from({ length: n }, (_, i) =>
      makeLand(`i${i}`, { controller: 'p', name: 'Island', subtype: 'Basic Island', produces: ['U'], tapped: false }));

    const their = lands => lands.map(l => ({ ...l, iid: `o_${l.iid}`, controller: 'o' }));
    const plains = n => mountains(n).map(l => ({ ...l, iid: `p${l.iid}`, name: 'Plains', subtype: 'Basic Plains', produces: ['W'] }));

    it('Chain Lightning: whoever it hits may pay {R}{R} to copy it', () => {
      position({ p: { hand: [real('chain_lightning')], bf: mountains(1) }, o: { hand: [], bf: [real('grizzly_bears', { controller: 'o' }), ...their(mountains(2))] } });
      untilAsked();
      act({ type: 'play', iid: 'chain_lightning', target: 'o' });
      const { view, waiting } = untilAsked();
      expect([view.opponent.life, view.you.life, waiting.kind, view.battlefield.filter(c => c.tapped).length]).toEqual([17, 17, 'main', 3]);
    });

    it('Chain Lightning: the player is asked, and only with the mana for it', () => {
      const hit = lands => {
        position({ active: 'o', phase: 'MAIN_1', p: { hand: [], bf: mountains(lands), life: 20 }, o: { life: 20, hand: [real('chain_lightning', { controller: 'o' })], bf: their(mountains(1)) } });
        return untilAsked();
      };
      const { waiting } = hit(2);
      expect(waiting.options.map(o => o.id)).toEqual(expect.arrayContaining(['NO', 'o', 'p']));
      act({ type: 'choose', id: 'o' });
      const { view } = untilAsked();
      expect([view.opponent.life, view.you.life]).toEqual([17, 17]);
    });

    it("Hasran Ogress: the opponent pays for it if it can, and otherwise takes the damage", () => {
      const life = lands => {
        position({ active: 'o', phase: 'COMBAT_ATTACKERS', turn: 5, attackers: [], blockers: {}, p: { hand: [], bf: [], life: 20 },
          o: { life: 20, hand: [], bf: [real('hasran_ogress', { controller: 'o' }), ...their(mountains(lands))] } });
        const { view } = untilAsked();
        return [view.opponent.life, view.you.life];
      };
      expect([life(2), life(1)]).toEqual([[20, 17], [17, 17]]);
    });

    it('Sunglasses of Urza: Plains pay for red cards, one mana each', () => {
      position({ p: { hand: [bolt, real('monss_goblin_raiders')], bf: [real('sunglasses_of_urza'), ...plains(1)] }, o: { hand: [], bf: [] } });
      expect(untilAsked().waiting.playable.map(c => c.iid)).toEqual(['bolt', 'monss_goblin_raiders']);
      act({ type: 'play', iid: 'bolt', target: 'o' });
      const { bf, mana } = host.current().p;
      expect([bf.find(c => c.iid === 'pm0').tapped, Object.values(mana).reduce((a, b) => a + b)]).toEqual([true, 0]);
    });

    it('the opponent winds up a Clockwork Beast in its upkeep', () => {
      untilAsked();
      position({ phase: 'END', active: 'p', p: { bf: [], hand: [] }, o: { hand: [], bf: [real('clockwork_beast', { controller: 'o', counters: { P1P0: 1 } }), ...their(mountains(6))] } });
      untilAsked();
      expect(host.current().o.bf[0].counters.P1P0).toBe(7);
    });

    it('Drain Life: only black mana pays for X', () => {
      const swamps = Array.from({ length: 3 }, (_, i) => real('swamp', { iid: `sw${i}` }));
      position({ p: { hand: [real('drain_life')], bf: [...swamps, ...plains(4)] }, o: { hand: [], bf: [] } });
      expect(untilAsked().waiting.playable.find(c => c.iid === 'drain_life').maxX).toBe(2);
      act({ type: 'play', iid: 'drain_life', target: 'o', x: 2 });
      untilAsked();
      expect([host.current().o.life, host.current().p.bf.filter(c => c.tapped).map(c => c.iid)]).toEqual([18, ['sw0', 'sw1', 'sw2', 'pm0']]);
    });

    it('asks what an upkeep costs, and offers only what the player can do', () => {
      expect(upkeep([real('elder_spawn'), ...islands(1)]).waiting.options.map(o => o.id)).toEqual(['SACRIFICE_ISLAND', 'DECLINE']);
      act({ type: 'choose', id: 'SACRIFICE_ISLAND' });
      expect(untilAsked().view.battlefield.map(c => c.id)).toEqual(['elder_spawn']);
    });

    it('takes the only way out by itself', () => {
      const life = host.current().p.life;
      const { waiting, view } = upkeep([real('elder_spawn')]);
      expect(waiting.kind).toBe('main');
      expect(view.battlefield).toEqual([]);
      expect(view.you.life).toBe(life - 6);
    });

    it('lets the player pick the land Serendib Djinn eats', () => {
      const { waiting } = upkeep([real('serendib_djinn'), ...islands(1), ...mountains(1)]);
      expect(waiting.options.map(o => o.id)).toEqual(['i0', 'm0']);
      act({ type: 'choose', id: 'm0' });
      expect(untilAsked().view.battlefield.map(c => c.iid)).toEqual(['serendib_djinn', 'i0']);
    });

    it('pays exactly the mana value Spell Blast needs', () => {
      untilAsked();
      const giant = makeSpell('giant', { name: 'Hill Giant', type: 'Creature', cost: '3R', cmc: 4 });
      const stack = [{ id: 's1', card: giant, caster: 'o', targets: [] }];
      const at = lands => {
        position({ phase: 'MAIN_1', active: 'o', stack, priorityWindow: true, priorityPasser: 'o',
          p: { bf: islands(lands), hand: [real('spell_blast')] }, o: { bf: [], hand: [] } });
        return parse(flow.next()).waiting;
      };
      expect(at(5)).toMatchObject({ kind: 'reply', playable: [{ iid: 'spell_blast', targets: ['giant'] }] });
      act({ type: 'play', iid: 'spell_blast', target: 'giant' });
      expect(host.current().stack.at(-1)).toMatchObject({ xVal: 4 });
      expect(at(4)?.playable ?? []).toEqual([]);
    });

    it('aims an Aura at what it says it goes on', () => {
      untilAsked();
      position({ p: { bf: [...mountains(1), ...islands(3), makeLand('swamp', { controller: 'p', name: 'Swamp', produces: ['B'], tapped: false }), mine('bear')],
        hand: [real('erosion', { cost: 'U' })] }, o: { bf: [theirs('ogre'), makeLand('plains', { controller: 'o' })], hand: [] } });
      const { playable } = parse(flow.next()).waiting;
      expect(playable[0].targets.sort()).toEqual(['i0', 'i1', 'i2', 'm0', 'plains', 'swamp']);
    });

    it('offers a once a turn ability once', () => {
      untilAsked();
      position({ p: { bf: [real('fire_drake'), ...mountains(3)], hand: [] }, o: { bf: [], hand: [] } });
      expect(parse(flow.next()).waiting.playable).toHaveLength(1);
      act({ type: 'play', iid: 'fire_drake' });
      expect(untilAsked().waiting.playable).toEqual([]);
    });
  });

  it('refuses an action nothing asked for', () => {
    untilAsked();
    expect(() => act({ type: 'block', blocks: {} })).toThrow(/Nothing is asking/);
  });

  it("deals the player one more card with Mage's Focus, also after a mulligan", () => {
    host.end();
    flow = createDuelFlow(host);
    flow.begin(JSON.stringify({ ...SETUP, handBonus: 1 }));
    untilAsked();
    expect(host.current().p.hand).toHaveLength(8);
    expect(host.current().o.hand).toHaveLength(7);
    act({ type: 'mulligan' });
    expect(host.current().p.hand).toHaveLength(8);
  });

  describe('what the rules in play allow', () => {
    const inPlay = id => ({ ...CARD_DB.find(c => c.id === id), iid: id, controller: 'p', tapped: false, summoningSick: false, counters: {}, enchantments: [] });
    const options = setup => {
      position({ phase: 'MAIN_1', active: 'p', landsPlayed: 0, castleMod: null, ...setup });
      return untilAsked().waiting.playable.map(o => o.iid);
    };
    const [first, second] = mountains(2);

    it('is one land a turn, any number with Fastbond, none with Worms of the Earth', () => {
      const hand = [first, second];
      expect(options({ p: { hand, bf: [] } })).toEqual(['m0', 'm1']);
      expect(options({ p: { hand, bf: [] }, landsPlayed: 1 })).toEqual([]);
      expect(options({ p: { hand, bf: [inPlay('fastbond')] }, landsPlayed: 1 })).toEqual(['m0', 'm1']);
      act({ type: 'play', iid: 'm0' });
      expect(host.current().p.bf.map(c => c.iid)).toContain('m0');
      expect(options({ p: { hand, bf: [] }, o: { bf: [inPlay('worms_of_the_earth')] } })).toEqual([]);
    });

    it("is one spell a turn in Xylos's castle", () => {
      const castle = { castleMod: { name: 'Tidal Lock' }, p: { hand: [bolt], bf: mountains(2) }, o: { bf: [], hand: [] } };
      expect(options({ ...castle, spellsThisTurn: 0 })).toEqual(['bolt']);
      expect(options({ ...castle, spellsThisTurn: 1 })).toEqual([]);
    });

    it("is twice the mana from each land in Sylvara's castle, and no more is tapped than needed", () => {
      const two = makeSpell('two', { name: 'Two', type: 'Sorcery', color: 'R', cost: 'RR', cmc: 2, effect: 'damage3' });
      const castle = { castleMod: { name: 'Overgrowth' }, p: { hand: [two], bf: mountains(3) }, o: { bf: [], hand: [] } };
      expect(options(castle)).toEqual(['two']);
      act({ type: 'play', iid: 'two', target: 'o' });
      expect(host.current().p.bf.filter(c => c.tapped)).toHaveLength(1);
      expect(Object.values(host.current().p.mana).reduce((a, b) => a + b, 0)).toBe(0);
    });
  });

  describe('with every deck', () => {
    const card = (id, over = {}) => ({ ...CARD_DB.find(c => c.id === id), iid: id, ...over });
    const bf = (id, over = {}) => card(id, {
      controller: 'p', tapped: false, summoningSick: false, damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
    });
    const lands = (type, color, n) => Array.from({ length: n }, (_, i) =>
      makeLand(`${color}${i}`, { controller: 'p', name: type, subtype: `Basic ${type}`, produces: [color], tapped: false }));
    const offered = (waiting, iid) => waiting.playable.find(o => o.iid === iid);

    it.each(Object.keys(ARCHETYPES))('%s can be played', key => {
      expect(() => flow.begin(JSON.stringify({ ...SETUP, playerArchetype: key }))).not.toThrow();
    });

    it('gives each colored symbol its own land, even when the first pick would be wrong', () => {
      const dual = makeLand('dual', { controller: 'p', name: 'Dual', produces: ['W', 'U'], tapped: false });
      const other = makeLand('other', { controller: 'p', name: 'Dual', produces: ['W', 'B'], tapped: false });
      const state = { p: { bf: [other, dual], mana: {} }, o: { bf: [] } };
      expect(planPayment(state, 'WU')).toHaveLength(2);
      expect(planPayment(state, 'WB')).toHaveLength(2);
      expect(planPayment(state, 'UB')).toHaveLength(2);
      expect(planPayment(state, 'UU')).toBeNull();
    });

    it('never taps Sol Ring for one mana while a land will do, because the rest would burn', () => {
      const state = { p: { bf: [bf('sol_ring'), ...lands('Island', 'U', 3)], mana: {} }, o: { bf: [] } };
      expect(planPayment(state, '1').map(t => t.iid)).toEqual(['U0']);
      expect(planPayment(state, '2').map(t => t.iid)).toEqual(['sol_ring']);
      expect(planPayment(state, '3').map(t => t.iid)).toEqual(['sol_ring', 'U0']);
    });

    it('keeps a land with Wild Growth for when both its mana are needed', () => {
      const grown = bf('forest', { iid: 'grown', enchantments: [{ iid: 'wg', name: 'Wild Growth', mod: { wildGrowth: true } }] });
      const state = { p: { bf: [grown, bf('forest')], mana: {} }, o: { bf: [] } };
      expect(planPayment(state, 'G').map(t => t.iid)).toEqual(['forest']);
      expect(planPayment(state, 'GG').map(t => t.iid)).toEqual(['grown']);
    });

    it('leaves Black Lotus alone until the player asks, then asks for a color', () => {
      position({ p: { hand: [card('white_knight')], bf: [bf('black_lotus')] }, o: { hand: [], bf: [] } });
      const { waiting } = untilAsked();
      expect(offered(waiting, 'white_knight')).toBeUndefined();
      expect(offered(waiting, 'black_lotus').kind).toBe('mana');
      act({ type: 'play', iid: 'black_lotus' });
      const ask = untilAsked().waiting;
      expect(ask).toMatchObject({ kind: 'choice', options: [{ id: 'W' }, { id: 'U' }, { id: 'B' }, { id: 'R' }, { id: 'G' }] });
      act({ type: 'choose', id: 'W' });
      const after = untilAsked();
      expect(after.view.you.mana).toBe('WWW');
      expect(offered(after.waiting, 'white_knight')).toBeDefined();
    });

    it('takes a sacrificed Black Lotus or Lotus Petal back until its mana is used', () => {
      for (const [id, color, mana] of [['black_lotus', 'W', '{W}{W}{W}'], ['lotus_petal', 'G', '{G}']]) {
        position({ phase: 'MAIN_1', active: 'p', p: { hand: [card('grizzly_bears')], bf: [{ ...getCardById(id), iid: id, controller: 'p', tapped: false, counters: {}, enchantments: [], eotBuffs: [] }], gy: [], mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 } }, o: { hand: [], bf: [] } });
        untilAsked();
        act({ type: 'play', iid: id });
        const ask = untilAsked().waiting;
        expect(ask.options.find(o => o.id === color).label, id).toBe(mana);
        act({ type: 'choose', id: color });
        expect(untilAsked().waiting.canUntap, id).toBe(true);
        act({ type: 'untap' });
        untilAsked();
        const { p } = host.current();
        expect([p.bf.map(c => [c.id, c.tapped]), p.gy, p.mana[color] ?? 0], id).toEqual([[[id, false]], [], 0]);
      }
    });

    it('lets the player stop passing', () => {
      position({ phase: 'MAIN_1', active: 'p', p: { hand: [], bf: [] }, o: { hand: [], bf: [] } });
      untilAsked();
      act({ type: 'endTurn' });
      let step = parse(flow.next());
      expect([step.waiting, step.passing]).toEqual([null, true]);
      expect(act({ type: 'keepPriority' }).passing).toBeUndefined();
    });

    it('has the AI pay for Iron Star with mana that its other cards cannot all use', () => {
      const giants = ['a', 'b'].map(iid => card('hill_giant', { iid, controller: 'o' }));
      const rocks = n => Array.from({ length: n }, (_, i) => bf('mountain', { iid: `r${i}`, controller: 'o' }));
      expect([4, 5].map(n => canSpare({ ...host.current(), o: { ...host.current().o, hand: giants, bf: rocks(n) } }, 1))).toEqual([false, true]);
    });

    it('offers a counterspell only while there is a spell to counter, and it works', () => {
      const bear = card('grizzly_bears', { controller: 'o' });
      position({
        active: 'o', phase: 'MAIN_1', stack: [{ id: 'item', card: bear, caster: 'o', targets: [], xVal: 1 }],
        p: { hand: [card('counterspell')], bf: lands('Island', 'U', 2) }, o: { hand: [], bf: [], gy: [] },
      });
      const { waiting } = untilAsked();
      expect(waiting).toMatchObject({ kind: 'reply', playable: [{ iid: 'counterspell', targets: ['grizzly_bears'] }] });
      expect(act({ type: 'play', iid: 'counterspell', target: 'grizzly_bears' }).events.find(e => e.type === 'cast').item.targets)
        .toEqual(['grizzly_bears']);
      const { view, events } = untilAsked();
      expect(events.filter(e => e.type === 'countered').map(e => e.item.card.id)).toEqual(['grizzly_bears']);
      expect(events.filter(e => e.type === 'resolve').map(e => e.item.card.id)).toEqual(['counterspell']);
      expect(view.opponent.graveyard.map(c => c.id)).toEqual(['grizzly_bears']);
      expect(view.battlefield.some(c => c.id === 'grizzly_bears')).toBe(false);
    });

    it("lets the player see their library and take a card with Demonic Tutor", () => {
      position({ p: { hand: [card('demonic_tutor')], bf: lands('Swamp', 'B', 2) }, o: { hand: [] } });
      untilAsked();
      act({ type: 'play', iid: 'demonic_tutor' });
      const { waiting } = untilAsked();
      expect(waiting.kind).toBe('choice');
      expect(waiting.options).toHaveLength(host.current().p.lib.length);
      const wanted = waiting.options[0];
      expect(wanted.card.name).toBe(wanted.label);
      act({ type: 'choose', id: wanted.id });
      expect(untilAsked().view.you.hand.map(c => c.iid)).toContain(wanted.id);
    });

    it('asks whether to pay for Force Spike only when the player can', () => {
      const spike = { id: 'spike', card: card('force_spike', { controller: 'o' }), caster: 'o', targets: ['mine'], xVal: 1 };
      const knight = { id: 'mine', card: card('white_knight'), caster: 'p', targets: [], xVal: 1 };
      const setUp = n => position({
        active: 'p', phase: 'MAIN_1', stack: [knight, spike], p: { hand: [], bf: lands('Plains', 'W', n) }, o: { hand: [], bf: [] },
      });
      setUp(1);
      expect(untilAsked().waiting).toMatchObject({ kind: 'choice', options: [{ id: 'pay' }, { id: 'no' }] });
      act({ type: 'choose', id: 'pay' });
      expect(untilAsked().view.battlefield.some(c => c.id === 'white_knight')).toBe(true);
      setUp(0);
      const { waiting, view, events } = untilAsked();
      expect(waiting.kind).toBe('main');
      expect(events.filter(e => e.type === 'countered').map(e => e.item.card.id)).toEqual(['white_knight']);
      expect(view.battlefield.some(c => c.id === 'white_knight')).toBe(false);
    });

    it('aims each spell only where its text allows', () => {
      position({
        p: {
          hand: ['terror', 'disenchant', 'unsummon', 'boomerang', 'sinkhole', 'regrowth', 'berserk'].map(id => card(id)),
          bf: [...lands('Swamp', 'B', 2), ...lands('Island', 'U', 2), ...lands('Plains', 'W', 1), ...lands('Forest', 'G', 1)], gy: [bolt],
        },
        o: { hand: [], bf: [bf('juggernaut', { controller: 'o' }), bf('black_knight', { controller: 'o' }), bf('grizzly_bears', { controller: 'o' }), bf('crusade', { controller: 'o' })] },
      });
      const { waiting } = untilAsked();
      const targets = iid => offered(waiting, iid).targets;
      expect(targets('terror')).toEqual(['grizzly_bears']);
      expect(targets('disenchant')).toEqual(['juggernaut', 'crusade']);
      expect(targets('unsummon')).toEqual(['juggernaut', 'black_knight', 'grizzly_bears']);
      expect(targets('boomerang')).toEqual(expect.arrayContaining(['crusade', 'B0']));
      expect(targets('sinkhole')).toEqual(['B0', 'B1', 'U0', 'U1', 'W0', 'G0']);
      expect(targets('regrowth')).toEqual(['bolt']);
    });

    it('will not let a creature that just arrived use a tap ability', () => {
      position({ p: { hand: [], bf: [bf('prodigal_sorcerer', { summoningSick: true })] }, o: { hand: [], bf: [] } });
      expect(untilAsked().waiting.playable).toEqual([]);
      position({ p: { hand: [], bf: [bf('prodigal_sorcerer')] }, o: { hand: [], bf: [] } });
      expect(offered(untilAsked().waiting, 'prodigal_sorcerer').targets).toEqual(['o', 'p', 'prodigal_sorcerer']);
    });

    describe('between the attack and the blocks', () => {
      const attacked = (pBf, hand = []) => {
        position({
          active: 'o', phase: 'COMBAT_ATTACKERS', attackers: ['orc'],
          p: { hand, bf: [...pBf, ...lands('Mountain', 'R', 3)] },
          o: { hand: [], bf: [theirs('orc', { power: 2, toughness: 2, attacking: true, tapped: true })] },
        });
        return untilAsked().waiting;
      };

      it('goes straight to the blocks when Wall of Fire could only pump itself, and offers that afterwards', () => {
        const waiting = attacked([bf('wall_of_fire')]);
        expect(waiting.kind).toBe('block');
        act({ type: 'block', blocks: { wall_of_fire: 'orc' } });
        const after = untilAsked();
        expect(after.waiting.kind).toBe('reply');
        expect(after.view.phase).toBe('COMBAT_AFTER_BLOCKERS');
        expect(offered(after.waiting, 'wall_of_fire')).toBeTruthy();
      });

      it('still stops when the player could kill an attacker, and says that the blocks come next', () => {
        expect(attacked([bf('wall_of_fire')], [bolt])).toMatchObject({ kind: 'reply', blocksNext: true });
        expect(attacked([], [bolt]).blocksNext).toBeUndefined();
      });
    });

    it('stops when unspent mana burns the player out on the way to combat', () => {
      position({
        p: { life: 1, hand: [], bf: [mine('bear')], mana: { W: 0, U: 0, B: 3, R: 0, G: 0, C: 0 } }, o: { hand: [], bf: [] },
      });
      expect(untilAsked().waiting.canAttack).toBe(true);
      act({ type: 'toCombat' });
      const { waiting, view } = untilAsked();
      expect(waiting.kind).toBe('over');
      expect(view.winner).toBe('o');
    });

    it('does not let the opponent answer its own ability with the same ability', () => {
      const victim = mine('elf', { power: 1, toughness: 1 });
      position({
        active: 'o', phase: 'MAIN_1', p: { hand: [], bf: [victim] },
        o: { hand: [], bf: [bf('triskelion', { controller: 'o', counters: { P1P1: 3 } })] },
      });
      let activations = 0;
      for (let i = 0; i < 40 && host.current().turn === 1 && host.current().active === 'o'; i++) {
        const { events, waiting } = parse(flow.next());
        activations += events.filter(e => e.type === 'cast' && e.item.ability).length;
        if (waiting) break;
      }
      expect(activations).toBe(1);
    });
  });
});

describe('cycling', () => {
  it('offers to cast the card or to cycle it', () => {
    untilAsked();
    position({ phase: 'MAIN_1', active: 'p', p: { bf: mountains(3), hand: [{ ...getCardById('flame_jet'), iid: 'jet', controller: 'p' }] } });
    const { waiting } = untilAsked();
    expect(waiting.playable).toMatchObject([{ iid: 'jet', kind: 'cycle', targets: null }]);
    act({ type: 'play', iid: 'jet' });
    const asked = untilAsked().waiting;
    expect(asked.options.map(o => o.label)).toEqual(['Cast it', 'Cycle {2}: draw a card', 'Cancel']);
    act({ type: 'choose', id: 'cycle' });
    untilAsked();
    expect(host.current().p.gy.map(c => c.iid)).toEqual(['jet']);
  });
});

describe('@engine Duel flow: Temporal Aperture', () => {
  it('offers the top card to click, and casts it without mana', () => {
    position({ phase: 'MAIN_1', active: 'p', stack: [], p: { bf: [], hand: [], lib: [{ ...bolt, iid: 'top', controller: 'p' }], aperture: { iid: 'top', turn: host.current().turn } }, o: { bf: [], hand: [], life: 20 } });
    const { waiting } = untilAsked();
    expect(waiting.playable).toContainEqual(expect.objectContaining({ iid: 'top', kind: 'spell' }));
    act({ type: 'play', iid: 'top', target: 'o' });
    untilAsked();
    expect([host.current().o.life, host.current().p.lib]).toEqual([17, []]);
  });
});
