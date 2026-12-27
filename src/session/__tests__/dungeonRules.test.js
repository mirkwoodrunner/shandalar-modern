/**
 * @module-tag engine
 * @module-tag overworld
 */
// What the rule of a dungeon does to its duels, against docs/SYSTEMS.md, Section 9.5.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getCardById } from '../../data/cards.js';
import { applyCostTax, attackBan, castableNow, getPow, getTou, xToPay } from '../../engine/DuelCore.js';
import { aiDecide, keepsCounterMana } from '../../engine/AI.js';
import { DUNGEON_MODIFIERS } from '../../engine/MapGenerator.js';
import { createCampaign } from '../campaign.js';
import { createDuelHost } from '../duelHost.js';
import { createDuelFlow } from '../duelFlow.js';

let host;
let flow;
const parse = json => JSON.parse(json);
const now = () => host.current();
const act = action => parse(flow.act(JSON.stringify(action)));
function untilAsked() {
  for (;;) {
    const step = parse(flow.next());
    if (step.waiting) return step;
  }
}
const real = (id, controller = 'p', over = {}) => ({
  ...(getCardById(id) ?? expect.fail(`There is no card called ${id}.`)),
  iid: id, controller, tapped: false, summoningSick: false, damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const copies = (id, n, controller = 'p') => Array.from({ length: n }, (_, i) => real(id, controller, { iid: `${controller}-${id}${i}` }));
/** Starts a duel under this rule. */
function begin(dungeonMod, more = {}) {
  host.end();
  flow = createDuelFlow(host);
  flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE', dungeonMod, ...more }));
  untilAsked();
  act({ type: 'keep' });
  return untilAsked();
}
/** Puts the duel in a set position, by default the player's main phase. */
function start(p, o = {}, rest = {}) {
  const s = now();
  const mana = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  host.apply({
    type: 'DEBUG_SET_ACTIVE',
    patch: { phase: 'MAIN_1', active: 'p', stack: [], priorityWindow: false, priorityPasser: null, ...rest, p: { ...s.p, mana, hand: [], bf: [], ...p }, o: { ...s.o, mana, hand: [], bf: [], ...o } },
  });
  return untilAsked();
}
const offer = ({ waiting }, iid) => waiting.playable?.filter(o => o.iid === iid && o.kind !== 'mana') ?? [];
const play = (iid, more = {}) => { act({ type: 'play', iid, ...more }); return untilAsked(); };
const choose = id => { act({ type: 'choose', id }); return untilAsked(); };
const on = iid => [...now().p.bf, ...now().o.bf].find(c => c.iid === iid);
const size = c => [getPow(c, now()), getTou(c, now())];

beforeEach(() => { host = createDuelHost(); });
afterEach(() => host.end());

describe('@engine Silence', () => {
  beforeEach(() => { begin('SILENCE'); });

  it('lets nobody cast an instant, but everything else', () => {
    const bf = copies('mountain', 3);
    const step = start({ hand: [real('lightning_bolt'), real('fireball')], bf }, { bf: [real('grizzly_bears', 'o')] });
    expect(offer(step, 'lightning_bolt')).toEqual([]);
    expect(offer(step, 'fireball')).toHaveLength(1);
    for (const who of ['p', 'o']) expect(castableNow(real('lightning_bolt', who), now(), who)).toBe(false);
    host.apply({ type: 'CAST_SPELL', who: 'p', iid: 'lightning_bolt', tgt: 'grizzly_bears' });
    expect(now().stack).toEqual([]);
    expect(now().p.hand).toHaveLength(2);
  });

  it('leaves abilities alone, and upkeep triggers', () => {
    const step = start({ bf: [real('prodigal_sorcerer')] }, { bf: [real('grizzly_bears', 'o')] });
    expect(offer(step, 'prodigal_sorcerer')).toHaveLength(1);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'UNTAP', active: 'p', p: { ...now().p, life: 20, bf: [real('juzam_djinn')] } } });
    for (let i = 0; i < 4 && now().phase !== 'MAIN_1'; i++) {
      host.apply({ type: 'ADVANCE_PHASE' });
      while (now().stack.length) host.apply({ type: 'RESOLVE_STACK' });
    }
    expect(now().p.life).toBe(19);
  });
});

describe('@engine Overload', () => {
  beforeEach(() => { begin('OVERLOAD'); start({}); });
  const price = (cost, over = {}) => applyCostTax(cost, real('hill_giant', 'p', { cost, ...over }), now());

  it('takes one generic mana off a spell, and never leaves less than one', () => {
    expect(['3R', '1R', '1', '2', 'RR', 'R', '0', 'XR', 'X2R'].map(cost => price(cost))).toEqual(['2R', '0R', '1', '1', 'RR', 'R', '0', 'XR', 'X1R']);
  });

  it('takes it off X when there is nothing else to take', () => {
    const x = (cost, n) => xToPay(real('fireball', 'p', { cost }), now(), n);
    expect([x('XR', 0), x('XR', 1), x('XR', 4), x('X2R', 4), x('X', 1), x('X', 3)]).toEqual([0, 0, 3, 4, 1, 2]);
    // Only black mana pays for this X.
    expect(xToPay(real('drain_life'), now(), 3)).toBe(3);
  });

  it('adds up with a Stone Calendar, still down to one', () => {
    start({ bf: [real('stone_calendar')] });
    expect(['4', '2', '1', '1R'].map(cost => price(cost))).toEqual(['2', '1', '0', '0R']);
  });

  it('goes for both players and is what they really pay', () => {
    expect(applyCostTax('3R', real('hill_giant', 'o'), now())).toBe('2R');
    expect(offer(start({ hand: [real('hill_giant')], bf: copies('mountain', 2) }), 'hill_giant')).toEqual([]);
    expect(offer(start({ hand: [real('hill_giant')], bf: copies('mountain', 3) }), 'hill_giant')).toHaveLength(1);
    play('hill_giant');
    expect(on('hill_giant')).toBeTruthy();
    expect(now().p.bf.filter(c => c.tapped)).toHaveLength(3);
  });

  it('pays one mana less for a Fireball', () => {
    const step = start({ hand: [real('fireball')], bf: copies('mountain', 3) }, { life: 20 });
    expect(offer(step, 'fireball')[0].maxX).toBe(3);
    play('fireball', { target: 'o', x: 3 });
    expect(now().o.life).toBe(17);
  });

  it('leaves abilities at their price', () => {
    expect(applyCostTax('3', real('hill_giant'), now(), true)).toBe('3');
  });
});

describe('@engine Eternal Twilight', () => {
  beforeEach(() => { begin('TWILIGHT'); });

  it('keeps everybody from attacking for three turns each', () => {
    const bf = [real('hill_giant')];
    for (const turn of [1, 5]) {
      const { waiting } = start({ bf }, {}, { turn });
      expect(waiting.canAttack).toBeFalsy();
    }
    expect(attackBan({ ...now(), turn: 6, active: 'o' }, real('hill_giant', 'o'))).toMatch('Eternal Twilight');
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'COMBAT_ATTACKERS' } });
    host.apply({ type: 'DECLARE_ATTACKER', iid: 'hill_giant' });
    expect(now().attackers).toEqual([]);
  });

  it('is over with the seventh turn, the fourth of the player', () => {
    expect(start({ bf: [real('hill_giant')] }, {}, { turn: 7 }).waiting.canAttack).toBe(true);
    expect(attackBan({ ...now(), turn: 8, active: 'o' }, real('hill_giant', 'o'))).toBeNull();
  });
});

describe('@engine Mana Surge', () => {
  /** Goes on to the player's next main phase, or the opponent's. */
  const toMain = who => {
    for (let i = 0; i < 40; i++) {
      host.apply({ type: 'ADVANCE_PHASE' });
      while (now().stack.length) host.apply({ type: 'RESOLVE_STACK' });
      if (now().phase === 'MAIN_1' && now().active === who) return;
    }
    expect.fail(`${who} never got to a main phase.`);
  };
  const colorless = () => ['p', 'o'].map(who => now()[who].mana.C);

  it('gives whoever is in their first main phase one colorless mana', () => {
    begin('MANA_SURGE', { ruleset: 'CLASSIC' });
    expect(colorless()).toEqual([1, 0]);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...now().p, bf: [], hand: [] }, o: { ...now().o, bf: [], hand: [] } } });
    toMain('o');
    expect(colorless()).toEqual([0, 1]);
    toMain('p');
    expect(colorless()).toEqual([1, 0]);
    while (now().phase !== 'MAIN_2') host.apply({ type: 'ADVANCE_PHASE' });
    expect(colorless()).toEqual([0, 0]);
  });

  it('does not burn, but everything else does', () => {
    begin('MANA_SURGE', { ruleset: 'CLASSIC' });
    expect(now().ruleset.manaBurn).toBe(true);
    const { life } = now().p;
    host.apply({ type: 'ADVANCE_PHASE' });
    expect(now().p.life).toBe(life);
    toMain('o');
    toMain('p');
    const mana = { ...now().p.mana, R: 2 };
    const before = now().p.life;
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...now().p, mana } } });
    host.apply({ type: 'ADVANCE_PHASE' });
    expect(now().p.life).toBe(before - 2);
    expect(now().p.surge).toBeUndefined();
  });

  it('can be spent', () => {
    begin('MANA_SURGE');
    const surge = { mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 1 }, surge: true };
    expect(offer(start({ ...surge, hand: [real('hill_giant')], bf: copies('mountain', 3) }), 'hill_giant')).toHaveLength(1);
    play('hill_giant');
    expect(on('hill_giant')).toBeTruthy();
    expect(now().p.mana.C).toBe(0);
  });
});

describe('@engine Cursed Ground', () => {
  beforeEach(() => { begin('CURSED_GROUND'); });
  const mana = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
  const enters = (id, p = {}, o = {}) => { start({ hand: [real(id)], mana, ...p }, o); return play(id); };

  it('puts a -1/-1 counter on creatures that survive it', () => {
    enters('hill_giant');
    expect([on('hill_giant').counters.M1M1, size(on('hill_giant'))]).toEqual([1, [2, 2]]);
    enters('llanowar_elves');
    expect([on('llanowar_elves').counters.M1M1, size(on('llanowar_elves'))]).toEqual([undefined, [1, 1]]);
    enters('sol_ring');
    expect(on('sol_ring').counters.M1M1).toBeUndefined();
  });

  it('counts what else changes the toughness', () => {
    enters('white_knight', { bf: [real('crusade')] });
    expect(size(on('white_knight'))).toEqual([2, 2]);
    enters('triskelion');
    expect(size(on('triskelion'))).toEqual([3, 3]);
  });

  it('spares creatures that were there before', () => {
    start({ bf: [real('hill_giant')] });
    expect(size(on('hill_giant'))).toEqual([3, 3]);
  });

  it('gets creatures that return from the graveyard', () => {
    start({ hand: [real('animate_dead')], mana, gy: [real('hill_giant')] });
    play('animate_dead', { target: 'hill_giant' });
    expect(on('hill_giant').counters.M1M1).toBe(1);
  });

  it('waits until Primal Clay has a shape', () => {
    enters('primal_clay');
    expect(on('primal_clay').counters.M1M1).toBeUndefined();
    choose('vanilla');
    expect(size(on('primal_clay'))).toEqual([2, 2]);
  });

  it('waits until Shapeshifter has a number, and spares it with a toughness of one', () => {
    enters('shapeshifter');
    choose('6');
    expect(size(on('shapeshifter'))).toEqual([6, 1]);
    enters('shapeshifter');
    choose('3');
    expect(size(on('shapeshifter'))).toEqual([2, 3]);
  });

  it('gets copies and tokens, once', () => {
    start({ hand: [real('clone')], mana }, { bf: [real('hill_giant', 'o')] });
    play('clone', { target: 'hill_giant' });
    expect(size(on('clone'))).toEqual([2, 2]);
    start({ hand: [real('dance_of_many')], mana }, { bf: [real('hill_giant', 'o')] });
    const asked = play('dance_of_many', { target: 'hill_giant' });
    expect(asked.waiting).toBeTruthy();
    const token = now().p.bf.find(c => c.isToken);
    expect([token.counters.M1M1, size(token)]).toEqual([1, [2, 2]]);
  });

  it('gets the opponent too', () => {
    start({}, { hand: [real('hill_giant', 'o')], mana }, { active: 'o' });
    if (!on('hill_giant')) {
      host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { active: 'o', phase: 'MAIN_1', stack: [] } });
      host.apply({ type: 'CAST_SPELL', who: 'o', iid: 'hill_giant' });
      host.apply({ type: 'RESOLVE_STACK' });
    }
    expect(on('hill_giant').counters.M1M1).toBe(1);
  });
});

describe('@engine Power Struggle', () => {
  beforeEach(() => { begin('POWER_STRUGGLE'); });
  /** The upkeep of `active`, with these permanents. `upkeep` lets everything in it happen, and says what waited on the stack. */
  function begins(p, o, active = 'p') {
    const s = now();
    const empty = { hand: [], gy: [], exile: [], life: 20 };
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'UNTAP', active, turn: 9, stack: [], priorityWindow: false, p: { ...s.p, ...empty, bf: p }, o: { ...s.o, ...empty, bf: o } } });
    host.apply({ type: 'ADVANCE_PHASE' });
    expect(now().phase).toBe('UPKEEP');
  }
  function upkeep(...sides) {
    begins(...sides);
    const waited = now().stack.map(i => i.card.id);
    while (now().stack.length) host.apply({ type: 'RESOLVE_STACK' });
    return waited;
  }
  const side = who => now()[who].bf.map(c => c.iid).sort();

  it('trades a random artifact, creature or land for one of the same type, in every upkeep', () => {
    for (const active of ['p', 'o']) {
      expect(upkeep([real('hill_giant')], [real('grizzly_bears', 'o')], active)).toEqual(['power_struggle']);
      expect([side('p'), side('o')]).toEqual([['grizzly_bears'], ['hill_giant']]);
      expect([on('grizzly_bears').owner, on('hill_giant').owner]).toEqual(['o', 'p']);
    }
    upkeep([real('mountain')], [real('grizzly_bears', 'o'), real('plains', 'o')]);
    expect([side('p'), side('o')]).toEqual([['plains'], ['grizzly_bears', 'mountain']]);
  });

  it('trades nothing if the opponent has no match for what luck picks', () => {
    const traded = Array.from({ length: 30 }, () => {
      upkeep([real('hill_giant'), real('mox_ruby')], [real('grizzly_bears', 'o')]);
      expect(on('mox_ruby').controller).toBe('p');
      return on('hill_giant').controller === 'o';
    });
    expect(new Set(traded)).toEqual(new Set([true, false]));
  });

  it('does nothing, without a word, if no type is on both sides', () => {
    expect(upkeep([real('hill_giant')], [real('mox_ruby', 'o'), real('plains', 'o')])).toEqual([]);
    expect(upkeep([], [real('plains', 'o')])).toEqual([]);
    expect(upkeep([real('bad_moon')], [real('bad_moon', 'o', { iid: 'moon2' })])).toEqual([]);
  });

  it('adds to the enchantment, which trades as well', () => {
    expect(upkeep([real('power_struggle'), real('hill_giant')], [real('grizzly_bears', 'o')])).toHaveLength(2);
    expect(side('p')).toEqual(['hill_giant', 'power_struggle']); // There and back.
  });

  it('leaves upkeep costs to whoever had the card until then', () => {
    begins([real('force_of_nature')], [real('grizzly_bears', 'o')]);
    untilAsked(); // Without green mana there is nothing to choose.
    expect([now().p.life, now().o.life, on('force_of_nature').controller]).toEqual([12, 20, 'o']);
  });

  it('sends a traded creature to the graveyard of its owner', () => {
    upkeep([real('hill_giant')], [real('grizzly_bears', 'o')]);
    start({ bf: [on('grizzly_bears'), real('mountain')], hand: [real('lightning_bolt')], gy: [] }, { gy: [] }, { turn: 9 });
    play('lightning_bolt', { target: 'grizzly_bears' });
    expect(now().p.gy.map(c => c.iid)).toEqual(['lightning_bolt']);
    expect(now().o.gy.map(c => c.iid)).toEqual(['grizzly_bears']);
  });

  it('shows the player what came and went', () => {
    begins([real('hill_giant')], [real('grizzly_bears', 'o')]);
    const events = [];
    const log = [];
    while (on('hill_giant').controller === 'p') {
      const step = parse(flow.next());
      events.push(...step.events);
      log.push(...step.log.map(l => l.text));
      if (step.waiting) act({ type: 'pass' });
    }
    const step = parse(flow.next());
    events.push(...step.events);
    log.push(...step.log.map(l => l.text));
    expect(events.filter(e => e.type === 'control').map(e => [e.who, e.iid]).sort()).toEqual([['o', 'hill_giant'], ['p', 'grizzly_bears']]);
    expect(log).toEqual(expect.arrayContaining(['You take control of Grizzly Bears.', 'Your opponent takes control of Hill Giant.']));
  });
});

describe('@engine The AI under these rules', () => {
  const lands = (id, n) => copies(id, n, 'o');
  /** What it casts, with and without the rule. */
  const casts = (rule, position) => [undefined, rule].map(dungeonMod => {
    begin(dungeonMod);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: position(now()) });
    return aiDecide(now()).filter(a => a.type === 'CAST_SPELL').map(a => a.iid);
  });
  const table = (s, o, more) => ({
    phase: 'MAIN_1', active: 'o', turn: 4, stack: [], priorityWindow: false, ...more, p: { ...s.p, hand: [], bf: [] }, o: { ...s.o, hand: [], bf: [], ...o },
  });

  it('keeps Ball Lightning for a turn with an attack', () => {
    expect(casts('TWILIGHT', s => table(s, { hand: [real('ball_lightning', 'o')], bf: lands('mountain', 3) }))).toEqual([['ball_lightning'], []]);
  });

  it('does not try to regenerate with an instant in Silence', () => {
    const bolt = { id: 'x', card: real('lightning_bolt'), caster: 'p', targets: ['hill_giant'], xVal: 0 };
    expect(casts('SILENCE', s => table(s, { hand: [real('death_ward', 'o')], bf: [...lands('plains', 2), real('hill_giant', 'o')] },
      { active: 'p', stack: [bolt], priorityWindow: true }))).toEqual([['death_ward'], []]);
  });

  it('does not count the mana of Mana Surge twice with Standing Stones', () => {
    // {1} becomes one mana of any color, which is no gain. So three lands and two in the pool are not enough for six.
    const position = (id, n) => s => table(s, { hand: [real(id, 'o')], bf: [real('standing_stones', 'o'), ...lands('mountain', n)] });
    for (const [n, cast] of [[3, []], [4, ['obsianus_golem']]]) {
      begin('MANA_SURGE');
      const { o, ...rest } = position('obsianus_golem', n)(now());
      host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { ...rest, o: { ...o, mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 2 } } } });
      expect(aiDecide(now()).filter(a => a.type === 'CAST_SPELL').map(a => a.iid)).toEqual(cast);
    }
  });

  it('keeps no mana for a counterspell in Silence', () => {
    const keeps = ['OVERLOAD', 'SILENCE'].map(dungeonMod => {
      begin(dungeonMod);
      const s = table(now(), { hand: [real('counterspell', 'o')], bf: lands('island', 2) });
      return keepsCounterMana({ ...now(), ...s }, [{ iid: 'o-island0' }]);
    });
    expect(keeps).toEqual([false, true]);
  });
});

describe('@engine @overworld The rule of a dungeon', () => {
  let campaign;
  const run = () => campaign.current();
  const go = (slices, input = {}) => parse(campaign.pass(slices, JSON.stringify(input)));
  function visit(id) {
    campaign = createCampaign();
    campaign.start('{"seed":7,"color":"G"}');
    const world = campaign.world.current();
    const tile = world.tiles.flat().find(t => t.structure === 'DUNGEON');
    world.enemies = [];
    // As older campaigns have it, with another text.
    tile.dungeonData = { ...tile.dungeonData, clued: true, mod: { id, name: 'Old name', desc: 'Old text.' } };
    campaign.world.jump(tile);
    world.visited = null;
    return go(1);
  }
  /** Walks the player into this enemy from the next field. */
  function meet(foe) {
    const { dungeon } = run();
    const near = dungeon.tiles.flat().find(c => c.type !== 'WALL' && Math.abs(c.x - foe.x) + Math.abs(c.y - foe.y) === 1);
    for (const cell of dungeon.tiles.flat()) cell.revealed = true;
    Object.assign(dungeon.player, { x: near.x + 0.5, y: near.y + 0.5 });
    return go(30, { x: foe.x + 0.5, y: foe.y + 0.5 });
  }
  function challenge() {
    campaign.choose('enter');
    return meet(run().dungeon.foes[0]);
  }

  it('is shown at the entrance and before each duel, and goes into the duel', () => {
    for (const { id, name, desc } of DUNGEON_MODIFIERS) {
      const line = `${name}. ${desc}`;
      expect(visit(id).window.lines).toContain(line);
      expect(challenge().window.lines).toContain(line);
      campaign.choose('fight');
      expect(run().duel.dungeonMod).toBe(id);
      expect(begin(id).view.rule).toEqual({ name, text: desc });
    }
  });

  it('is not there in a visit that began before dungeons had rules', () => {
    visit('SILENCE');
    campaign.choose('enter');
    const old = parse(campaign.save());
    delete old.state.run.dungeon.rule;
    campaign.resume(JSON.stringify(old));
    const { foes } = run().dungeon;
    expect(meet(foes[0]).window.lines.join(' ')).not.toMatch('Silence');
    campaign.choose('fight');
    expect(run().duel.dungeonMod).toBeUndefined();
  });
});
