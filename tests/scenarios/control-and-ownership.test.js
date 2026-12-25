/**
 * @module-tag engine
 */
// tests/scenarios/control-and-ownership.test.js
// Taking control (Control Magic, Steal Artifact, Aladdin), Animate Dead as an Aura, whose graveyard a card goes
// to, Auras without a host, and damage that was prevented. Found on 2026-12-25 after DEATH-1.

import { describe, it, expect } from 'vitest';
import { duelReducer, getPow, getTou, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const cards = (list, controller) => list.map(c => (typeof c === 'string' ? real(c, controller) : c));
const board = (p, o = [], over = {}) => recomputeTypeEffects(makeState({ pBf: cards(p, 'p'), oBf: cards(o, 'o'), ...over }));
const onStack = s => ({ ...s, ruleset: { ...s.ruleset, triggersOnStack: true } });
const settle = s => {
  let ns = s;
  while (ns.stack.length && !ns.pendingChoice) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
  return ns;
};
const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const put = (s, id, tgt, more = {}) => duelReducer({ ...s, p: { ...s.p, hand: [...s.p.hand, real(id)], mana: RICH } },
  { type: 'CAST_SPELL', who: 'p', iid: id, tgt, xVal: 1, ...more });
const cast = (...args) => settle(put(...args));
const use = (s, iid, tgt) => settle(duelReducer({ ...s, p: { ...s.p, mana: RICH } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid, tgt }));
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
/** Which cards are where, without empty zones: { pbf: [...], ogy: [...] }. */
const zones = s => Object.fromEntries(['p', 'o'].flatMap(w => ['bf', 'hand', 'gy', 'exile'].map(z => [w + z, s[w][z].map(c => c.id)])).filter(([, ids]) => ids.length));
const inGy = (s, w, ids) => ({ ...s, [w]: { ...s[w], gy: ids.map(id => real(id, w)) } });
const fight = (s, attacker, blocker) => settle(duelReducer({
  ...s, phase: PHASE.COMBAT_AFTER_BLOCKERS, active: 'p', attackers: [attacker], blockers: blocker ? { [blocker]: attacker } : {},
  p: { ...s.p, bf: s.p.bf.map(c => (c.iid === attacker ? { ...c, attacking: true, tapped: true } : c)) },
  o: { ...s.o, bf: s.o.bf.map(c => (c.iid === blocker ? { ...c, blocking: attacker } : c)) },
}, { type: 'ADVANCE_PHASE' }));

describe.each([['at once', s => s], ['on the stack', onStack]])('@engine Scenario: control and ownership, triggers %s', (_, rules) => {
  const stolen = (over = {}) => cast(rules(board([], [real('hill_giant', 'o', over)])), 'control_magic', 'hill_giant');

  it('Control Magic: the creature stays as it is, and can\'t attack yet', () => {
    const s = stolen({ tapped: true, damage: 1, counters: { P1P1: 1 } });
    expect(find(s, 'hill_giant')).toMatchObject({ controller: 'p', owner: 'o', tapped: true, damage: 1, counters: { P1P1: 1 }, summoningSick: true });
    expect(zones(s)).toEqual({ pbf: ['hill_giant', 'control_magic'] });
  });

  it.each(['disenchant', 'tranquility'])('Control Magic and %s: the creature goes back', spell => {
    const s = cast(stolen(), spell, 'control_magic');
    expect(zones(s)).toEqual({ obf: ['hill_giant'], pgy: expect.arrayContaining(['control_magic', spell]) });
    expect([find(s, 'hill_giant').owner, find(s, 'hill_giant').controlGrant, find(s, 'hill_giant').summoningSick]).toEqual([undefined, undefined, true]);
  });

  it.each([['terror', 'ogy'], ['unsummon', 'ohand'], ['swords_to_plowshares', 'oexile']])('a stolen creature and %s: it goes to its owner, and Control Magic goes too', (spell, zone) => {
    const s = cast(stolen(), spell, 'hill_giant');
    expect(zones(s)).toEqual({ [zone]: ['hill_giant'], pgy: expect.arrayContaining(['control_magic', spell]) });
    expect(s.o[zone.slice(1)][0]).not.toHaveProperty('owner');
  });

  it('Control Magic on top of Old Man of the Sea: one after the other ends', () => {
    let s = use(rules(board(['old_man_of_the_sea'], [real('grizzly_bears', 'o')])), 'old_man_of_the_sea', 'grizzly_bears');
    // The opponent takes it back with their own Control Magic, and loses that again.
    s = { ...s, o: { ...s.o, hand: [real('control_magic', 'o')], mana: RICH }, active: 'o' };
    s = settle(duelReducer(s, { type: 'CAST_SPELL', who: 'o', iid: 'control_magic', tgt: 'grizzly_bears' }));
    expect(find(s, 'grizzly_bears').controller).toBe('o');
    const back = cast({ ...s, active: 'p' }, 'disenchant', 'control_magic');
    expect([find(back, 'grizzly_bears').controller, find(back, 'grizzly_bears').owner]).toEqual(['p', 'o']);
    expect(find(cast(back, 'terror', 'old_man_of_the_sea'), 'grizzly_bears').controller).toBe('o');
  });

  it('Steal Artifact: keeps what is on the artifact, and gives it back', () => {
    const s = cast(rules(board([], [real('sol_ring', 'o', { tapped: true, counters: { X: 2 } })])), 'steal_artifact', 'sol_ring');
    expect(find(s, 'sol_ring')).toMatchObject({ controller: 'p', tapped: true, counters: { X: 2 } });
    expect(find(cast(s, 'disenchant', 'steal_artifact'), 'sol_ring').controller).toBe('o');
    expect(zones(cast(s, 'shatter', 'sol_ring'))).toEqual({ ogy: ['sol_ring'], pgy: expect.arrayContaining(['steal_artifact', 'shatter']) });
  });

  it('Aladdin loses the artifact when somebody takes Aladdin', () => {
    let s = use(rules(board(['aladdin'], ['sol_ring'])), 'aladdin', 'sol_ring');
    expect(find(s, 'sol_ring').controller).toBe('p');
    s = { ...s, active: 'o', o: { ...s.o, hand: [real('control_magic', 'o')], mana: RICH } };
    s = settle(duelReducer(s, { type: 'CAST_SPELL', who: 'o', iid: 'control_magic', tgt: 'aladdin' }));
    expect([find(s, 'aladdin').controller, find(s, 'sol_ring').controller]).toEqual(['o', 'o']);
  });

  it('a stolen creature\'s "when this dies" is for whoever controlled it, except where it says owner', () => {
    const onulet = cast(cast(rules(board([], ['onulet'])), 'control_magic', 'onulet'), 'shatter', 'onulet');
    expect([onulet.p.life, onulet.o.life, zones(onulet).ogy]).toEqual([22, 20, ['onulet']]);
    const mummy = cast(cast(rules(board([], ['cyclopean_mummy'])), 'control_magic', 'cyclopean_mummy'), 'wrath_of_god');
    expect(zones(mummy).oexile).toEqual(['cyclopean_mummy']);
    const avatar = cast(cast(rules(board([], ['personal_incarnation'])), 'control_magic', 'personal_incarnation'), 'terror', 'personal_incarnation');
    expect([avatar.p.life, avatar.o.life]).toEqual([20, 10]);
  });

  it('Obelisk of Undoing doesn\'t return a stolen creature', () => {
    const s = cast(rules(board(['obelisk_of_undoing'], ['hill_giant'])), 'control_magic', 'hill_giant');
    expect(find(use(s, 'obelisk_of_undoing', 'hill_giant'), 'hill_giant').controller).toBe('p');
  });

  it('Animate Dead: -1/-0, and the creature goes with it', () => {
    const s = cast(inGy(rules(board([])), 'o', ['craw_wurm']), 'animate_dead', 'craw_wurm');
    expect([getPow(find(s, 'craw_wurm'), s), getTou(find(s, 'craw_wurm'), s), find(s, 'craw_wurm').owner]).toEqual([5, 4, 'o']);
    expect(zones(cast(s, 'disenchant', 'animate_dead'))).toEqual({ ogy: ['craw_wurm'], pgy: expect.arrayContaining(['animate_dead', 'disenchant']) });
    expect(zones(cast(s, 'unsummon', 'craw_wurm'))).toEqual({ ohand: ['craw_wurm'], pgy: expect.arrayContaining(['animate_dead', 'unsummon']) });
    expect(zones(cast(s, 'terror', 'craw_wurm'))).toEqual({ ogy: ['craw_wurm'], pgy: expect.arrayContaining(['animate_dead', 'terror']) });
  });

  it('Animate Dead: nothing stays behind if the creature can\'t', () => {
    for (const id of ['white_knight', 'mold_demon']) {
      const s = cast(inGy(rules(board([])), 'p', [id]), 'animate_dead', id);
      expect(zones(s)).toEqual({ pgy: expect.arrayContaining([id, 'animate_dead']) });
      expect([s.p.gy.length, !!s.skipEtbPush]).toEqual([2, false]);
    }
  });

  it('Animate Dead stays on a Clone that becomes something', () => {
    let s = cast(inGy(rules(board([], ['hill_giant'])), 'p', ['clone']), 'animate_dead', 'clone');
    s = settle(duelReducer(s, { type: 'RESOLVE_CHOICE', optionId: 'hill_giant' }));
    expect([getPow(find(s, 'clone'), s), getTou(find(s, 'clone'), s)]).toEqual([2, 3]);
    expect(zones(cast(s, 'disenchant', 'animate_dead')).pbf).toBeUndefined();
  });

  it('a token\'s own "when this dies" happens, and Dance of Many goes at once', () => {
    const s = cast(rules(board([], ['onulet'])), 'dance_of_many', 'onulet');
    const after = cast(s, 'shatter', s.p.bf.find(c => c.isToken).iid);
    expect([after.p.life, zones(after)]).toEqual([22, { obf: ['onulet'], pgy: expect.arrayContaining(['shatter', 'dance_of_many']) }]);
  });
});

describe('@engine Scenario: Auras and their creature', () => {
  it.each(['holy_strength', 'control_magic', 'paralyze', 'animate_dead'])('%s goes to the graveyard if its target is gone', id => {
    const start = id === 'animate_dead' ? inGy(board([]), 'o', ['hill_giant']) : board([], ['hill_giant']);
    const cast1 = put(start, id, 'hill_giant');
    const s = settle({ ...cast1, o: { ...cast1.o, bf: [], gy: [], exile: [real('hill_giant', 'o')] } });
    expect(zones(s)).toEqual({ pgy: [id], oexile: ['hill_giant'] });
  });

  it('the Aura goes away with a creature that phases out or is exiled for a while, and comes back with it', () => {
    const weak = cast(board(['tawnos_coffin'], ['hill_giant']), 'weakness', 'hill_giant');
    const away = use(weak, 'tawnos_coffin', 'hill_giant');
    expect(zones(away)).toEqual({ pbf: ['tawnos_coffin'], oexile: ['hill_giant'] });
    const back = cast(away, 'shatter', 'tawnos_coffin');
    expect([zones(back).pbf, zones(back).obf, getPow(find(back, 'hill_giant'), back)]).toEqual([['weakness'], ['hill_giant'], 1]);
    const phased = cast(weak, 'oubliette', 'hill_giant');
    expect(zones(phased).pbf).toEqual(['tawnos_coffin', 'oubliette']);
    expect(zones(cast(phased, 'disenchant', 'oubliette'))).toMatchObject({ pbf: ['tawnos_coffin', 'weakness'], obf: ['hill_giant'] });
  });

  it.each(['tawnos_coffin', 'oubliette'])('a stolen creature comes back from %s still stolen', id => {
    const s = cast(board(id === 'oubliette' ? [] : [id], ['hill_giant']), 'control_magic', 'hill_giant');
    const away = id === 'oubliette' ? cast(s, id, 'hill_giant') : use(s, id, 'hill_giant');
    expect(find(away, 'hill_giant')).toBeUndefined();
    const back = cast(away, 'disenchant', id);
    expect(find(back, 'hill_giant')).toMatchObject({ controller: 'p', owner: 'o' });
    expect(find(cast(back, 'tranquility'), 'hill_giant').controller).toBe('o');
  });
});

describe('@engine Scenario: damage that was prevented', () => {
  const hand = s => ({ ...s, o: { ...s.o, hand: [real('forest', 'o')] } });
  const shield = (s, n) => ({ ...s, o: { ...s.o, damageShield: n } });

  it('Nicol Bolas: no discard without damage', () => {
    expect(fight(shield(hand(board(['nicol_bolas'])), 20), 'nicol_bolas').o).toMatchObject({ life: 20, hand: [{ id: 'forest' }] });
    expect(fight(shield(hand(board(['nicol_bolas'])), 6), 'nicol_bolas').o).toMatchObject({ life: 19, hand: [] });
  });

  it('Marsh Viper and Pit Scorpion: no poison either, and else once', () => {
    for (const [id, n] of [['marsh_viper', 2], ['pit_scorpion', 1]]) {
      expect(fight(shield(board([id]), 5), id).o.poisonCounters ?? 0).toBe(0);
      expect(fight(board([id]), id).o.poisonCounters).toBe(n);
    }
  });

  it('El-Hajjaj and Spirit Link: life for the damage that was dealt', () => {
    expect(fight(board(['el_hajjaj']), 'el_hajjaj').p.life).toBe(21);
    expect(fight(board(['el_hajjaj'], ['hill_giant']), 'el_hajjaj', 'hill_giant').p.life).toBe(21);
    const guarded = board(['el_hajjaj'], [real('hill_giant', 'o', { damageShield: 5 })]);
    expect(fight(guarded, 'el_hajjaj', 'hill_giant').p.life).toBe(20);
    const linked = cast(board(['hill_giant'], [real('craw_wurm', 'o', { damageShield: 2 })]), 'spirit_link', 'hill_giant');
    expect(fight(linked, 'hill_giant', 'craw_wurm').p.life).toBe(21);
  });

  it('losing life isn\'t damage: Personal Incarnation through a shield', () => {
    expect(cast(shield(board([], ['personal_incarnation']), 20), 'terror', 'personal_incarnation').o.life).toBe(10);
  });
});

describe('@engine Scenario: entering tapped, Resurrection and the London mulligan', () => {
  it('Leviathan and Nevinyrral\'s Disk enter tapped however they enter', () => {
    expect(find(cast(inGy(board([]), 'p', ['leviathan']), 'resurrection', 'leviathan'), 'leviathan').tapped).toBe(true);
  });

  it('Kismet: also without being cast, for tokens and for a Mold Demon', () => {
    const under = p => board(p, ['kismet']);
    expect(find(cast(inGy(under([]), 'p', ['hill_giant']), 'resurrection', 'hill_giant'), 'hill_giant').tapped).toBe(true);
    const swamps = [0, 1].map(i => real('swamp', 'p', { iid: `swamp-${i}` }));
    expect(find(cast(under(swamps), 'mold_demon'), 'mold_demon').tapped).toBe(true);
    expect(find(cast(under([]), 'shapeshifter'), 'shapeshifter').tapped).toBe(true);
    const hive = use(under(['the_hive']), 'the_hive');
    expect(hive.p.bf.find(c => c.isToken).tapped).toBe(true);
  });

  it('Resurrection returns the creature it is aimed at, or the latest', () => {
    const s = inGy(board([]), 'p', ['craw_wurm', 'grizzly_bears']);
    expect(zones(cast(s, 'resurrection', 'craw_wurm')).pbf).toEqual(['craw_wurm']);
    expect(zones(cast(s, 'resurrection')).pbf).toEqual(['grizzly_bears']);
    expect(zones(cast(s, 'resurrection', 'somebody_else')).pbf).toBeUndefined();
  });

  it('London mulligan: the card goes to the bottom', () => {
    const lib = Array.from({ length: 10 }, (_, i) => real('grizzly_bears', 'p', { iid: `c${i}`, cmc: i }));
    const s = makeState({});
    const after = duelReducer({ ...s, turn: 1, ruleset: { ...s.ruleset, londonMulligan: true, startingHandSize: 10 }, p: { ...s.p, lib, hand: [], bf: [] } }, { type: 'MULLIGAN', who: 'p' });
    expect([after.p.hand.length, after.p.lib.map(c => c.cmc)]).toEqual([9, [9]]);
    const small = duelReducer({ ...s, turn: 1, ruleset: { ...s.ruleset, londonMulligan: true, startingHandSize: 7 }, p: { ...s.p, lib, hand: [], bf: [] } }, { type: 'MULLIGAN', who: 'p' });
    expect(small.p.lib.at(-1).cmc).toBeGreaterThan(Math.max(...small.p.hand.map(c => c.cmc)));
  });
});
