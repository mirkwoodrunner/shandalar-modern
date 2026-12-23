/**
 * @module-tag engine
 */
// Bugs found by playing duels on 2026-12-23. Every card is the real one from cards.js.

import { describe, expect, it } from 'vitest';
import { duelReducer, getPow, getTou, hasKw } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { CARD_DB } from '../../src/data/cards.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const data = id => CARD_DB.find(c => c.id === id);
const real = (id, controller, over = {}) => ({
  ...data(id), iid: id, controller, tapped: false, summoningSick: false, damage: 0,
  counters: { ...(data(id).etbCounters ?? {}) }, enchantments: [], eotBuffs: [], ...over,
});
const TURN = { damageLog: [], attackedThisCombat: [], venomTargets: [], mustAttackEligible: [], sengirDamagedIids: [], damageBySourceType: {}, damageTakenThisTurn: {} };
function table(over) {
  const s = makeState(over);
  return { ...s, turnState: { ...s.turnState, ...TURN } };
}
const act = (s, type, more = {}) => duelReducer(s, { type, ...more });
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const mana = (over = {}) => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, ...over });

/** Resolves this card as a spell, with its real effect. */
function resolve(s, id, caster, targets = [], xVal = 1) {
  const item = { id: `cast-${id}`, card: real(id, caster), caster, targets, xVal };
  return act({ ...s, stack: [item] }, 'RESOLVE_STACK');
}
/** Uses a permanent's ability and resolves it. */
function use(s, iid, who, more = {}) {
  const used = act(s, 'ACTIVATE_ABILITY', { who, iid, ...more });
  expect(used.stack).toHaveLength(1);
  return act({ ...used, priorityWindow: false }, 'RESOLVE_STACK');
}
function advanceTo(s, phase) {
  let now = s;
  for (let i = 0; i < 20 && now.phase !== phase; i++) now = act({ ...now, priorityWindow: false }, 'ADVANCE_PHASE');
  expect(now.phase).toBe(phase);
  return now;
}
function fight(s, attacker, blocker) {
  let now = act({ ...s, phase: 'COMBAT_ATTACKERS' }, 'DECLARE_ATTACKER', { iid: attacker });
  now = advanceTo(now, 'COMBAT_BLOCKERS');
  if (blocker) now = act(now, 'DECLARE_BLOCKER', { blId: blocker, attId: attacker });
  return now;
}

describe('@engine Damage to each creature respects protection', () => {
  it('Pestilence does not hurt White Knight', () => {
    let s = table({ pBf: [real('white_knight', 'p'), real('savannah_lions', 'p')], oBf: [real('pestilence', 'o')] });
    s = { ...s, o: { ...s.o, mana: mana({ B: 2 }) } };
    s = use(use(s, 'pestilence', 'o'), 'pestilence', 'o');
    expect(find(s, 'white_knight').damage).toBe(0);
    expect(find(s, 'savannah_lions')).toBeUndefined();
    expect(s.p.life).toBe(18);
  });

  it.each([['earthquake'], ['inferno']])('%s spares a creature with protection from red', id => {
    const safe = real('savannah_lions', 'p', { iid: 'safe', protection: 'red' });
    const s = resolve(table({ pBf: [safe, real('white_knight', 'p')] }), id, 'o', [], 3);
    expect(find(s, 'safe').damage).toBe(0);
    expect(find(s, 'white_knight')).toBeUndefined();
  });
});

describe('@engine Aura abilities', () => {
  const enchanted = (aura, pool) => {
    const s = resolve(table({ pBf: [real('white_knight', 'p')] }), aura, 'p', ['white_knight']);
    return { ...s, p: { ...s.p, mana: mana(pool) } };
  };

  it.each([
    ['blessing', { W: 2 }, 4, 4], ['firebreathing', { R: 2 }, 4, 2], ['holy_armor', { W: 2 }, 2, 6],
  ])('%s pumps the creature it is on, until end of turn', (aura, pool, power, toughness) => {
    let s = enchanted(aura, pool);
    const before = [getPow(find(s, 'white_knight'), s), getTou(find(s, 'white_knight'), s)];
    s = use(use(s, aura, 'p'), aura, 'p');
    expect([getPow(find(s, 'white_knight'), s), getTou(find(s, 'white_knight'), s)]).toEqual([power, toughness]);
    s = advanceTo({ ...s, active: 'p' }, 'CLEANUP');
    s = advanceTo(s, 'UNTAP');
    expect([getPow(find(s, 'white_knight'), s), getTou(find(s, 'white_knight'), s)]).toEqual(before);
  });

  it('The Brute regenerates its creature', () => {
    const s = use(enchanted('the_brute', { R: 3 }), 'the_brute', 'p');
    expect(find(s, 'white_knight').regenerating).toBe(true);
  });
});

describe('@engine Auras leave together with their creature', () => {
  const onKnight = () => resolve(table({ pBf: [real('white_knight', 'p')] }), 'holy_strength', 'p', ['white_knight']);

  it('has one copy in the graveyard and none on the battlefield when the creature dies', () => {
    const s = resolve(onKnight(), 'wrath_of_god', 'o');
    expect(s.p.bf).toHaveLength(0);
    expect(s.p.gy.map(c => c.id).sort()).toEqual(['holy_strength', 'white_knight']);
  });

  it('stops working when the Aura is destroyed', () => {
    const s = resolve(onKnight(), 'disenchant', 'o', ['holy_strength']);
    expect(getPow(find(s, 'white_knight'), s)).toBe(2);
    expect(find(s, 'white_knight').enchantments).toHaveLength(0);
    expect(s.p.gy.map(c => c.id)).toEqual(['holy_strength']);
  });

  it('kills a creature that only lived because of it', () => {
    let s = onKnight();
    s = { ...s, p: { ...s.p, bf: s.p.bf.map(c => (c.iid === 'white_knight' ? { ...c, damage: 2 } : c)) } };
    s = resolve(s, 'disenchant', 'o', ['holy_strength']);
    expect(find(s, 'white_knight')).toBeUndefined();
  });

  it('takes the regeneration ability away with the Regeneration Aura', () => {
    let s = resolve(table({ pBf: [real('white_knight', 'p')] }), 'regeneration', 'p', ['white_knight']);
    expect(find(s, 'white_knight').activated.effect).toBe('regenerate');
    s = resolve(s, 'disenchant', 'o', ['regeneration']);
    expect(find(s, 'white_knight').activated).toBeUndefined();
  });
});

describe('@engine Berserk', () => {
  const berserked = () => resolve(table({ pBf: [real('white_knight', 'p')], phase: 'MAIN_1' }), 'berserk', 'p', ['white_knight']);

  it('destroys the creature at the end step if it attacked', () => {
    let s = fight(berserked(), 'white_knight');
    s = advanceTo(s, 'MAIN_2');
    expect(s.o.life).toBe(16);
    expect(find(s, 'white_knight')).toBeDefined();
    s = advanceTo(s, 'END');
    expect(s.p.gy.map(c => c.id)).toContain('white_knight');
  });

  it('leaves one that did not attack, and the bonus wears off', () => {
    const s = advanceTo(berserked(), 'UNTAP');
    expect(getPow(find(s, 'white_knight'), s)).toBe(2);
    expect(hasKw(find(s, 'white_knight'), 'TRAMPLE', s)).toBe(false);
  });
});

describe('@engine Discards the player chooses', () => {
  const hand = () => ['plains', 'white_knight', 'disenchant'].map(id => real(id, 'p'));
  const scepter = pHand => {
    const s = table({ oBf: [real('disrupting_scepter', 'o')], pHand, active: 'o' });
    return use({ ...s, o: { ...s.o, mana: mana({ C: 3 }) } }, 'disrupting_scepter', 'o', { tgt: 'p' });
  };

  it('Disrupting Scepter asks which card', () => {
    let s = scepter(hand());
    expect(s.pendingCleanupDiscard).toMatchObject({ controller: 'p', count: 1, sourceName: 'Disrupting Scepter' });
    s = act(s, 'RESOLVE_CLEANUP_DISCARD', { iids: ['white_knight'] });
    expect(s.pendingCleanupDiscard).toBeNull();
    expect(s.p.hand.map(c => c.id)).toEqual(['plains', 'disenchant']);
    expect(s.p.gy.map(c => c.id)).toEqual(['white_knight']);
  });

  it('does not ask about a last card', () => {
    const s = scepter(hand().slice(0, 1));
    expect(s.pendingCleanupDiscard).toBeFalsy();
    expect(s.p.hand).toHaveLength(0);
  });
});

describe('@engine Balance', () => {
  const lands = (who, n) => Array.from({ length: n }, (_, i) => real('plains', who, { iid: `${who}-land${i}` }));

  it('lets the player choose lands, then cards, then creatures', () => {
    let s = resolve(table({
      pBf: [...lands('p', 3), real('white_knight', 'p'), real('savannah_lions', 'p')],
      oBf: [...lands('o', 1), real('hill_giant', 'o')],
      pHand: [real('disenchant', 'p'), real('swords_to_plowshares', 'p')], oHand: [real('shatter', 'o')],
    }), 'balance', 'o');
    expect(s.pendingChoice).toMatchObject({ controller: 'p', kind: 'balanceSacrifice', stage: 'land' });
    s = act(s, 'RESOLVE_CHOICE', { optionId: 'p-land0' });
    s = act(s, 'RESOLVE_CHOICE', { optionId: 'p-land2' });
    expect(s.pendingCleanupDiscard).toMatchObject({ controller: 'p', count: 1, sourceName: 'Balance' });
    s = act(s, 'RESOLVE_CLEANUP_DISCARD', { iids: ['disenchant'] });
    expect(s.pendingChoice.options.map(o => o.id)).toEqual(['white_knight', 'savannah_lions']);
    s = act(s, 'RESOLVE_CHOICE', { optionId: 'white_knight' });
    expect(s.pendingChoice).toBeNull();
    expect(s.p.bf.map(c => c.iid)).toEqual(['p-land1', 'savannah_lions']);
    expect(s.p.hand.map(c => c.id)).toEqual(['swords_to_plowshares']);
    expect(s.o.bf).toHaveLength(2);
  });

  it('asks nothing when everything goes, and the AI loses its own surplus', () => {
    const s = resolve(table({ pBf: [real('white_knight', 'p')], oBf: lands('o', 2) }), 'balance', 'p');
    expect(s.pendingChoice).toBeFalsy();
    expect([...s.p.bf, ...s.o.bf]).toHaveLength(0);
  });
});

describe('@engine Clockwork Beast', () => {
  const beast = over => real('clockwork_beast', 'p', over);
  const counters = s => find(s, 'clockwork_beast').counters.P1P0;

  it('is a 7/4 that loses a counter for attacking, and none for staying home', () => {
    let s = table({ pBf: [beast()] });
    expect([getPow(find(s, 'clockwork_beast'), s), getTou(find(s, 'clockwork_beast'), s)]).toEqual([7, 4]);
    expect(counters(advanceTo(s, 'MAIN_2'))).toBe(7);
    s = advanceTo(fight(s, 'clockwork_beast'), 'MAIN_2');
    expect(counters(s)).toBe(6);
    expect(getPow(find(s, 'clockwork_beast'), s)).toBe(6);
  });

  it('loses a counter for blocking', () => {
    const s = table({ pBf: [beast()], oBf: [real('savannah_lions', 'o')], active: 'o' });
    expect(counters(advanceTo(fight(s, 'savannah_lions', 'clockwork_beast'), 'MAIN_2'))).toBe(6);
  });

  it('can be wound up in the upkeep, up to seven counters', () => {
    const s = table({ pBf: [beast({ counters: { P1P0: 4 } })], phase: 'UPKEEP' });
    const rich = { ...s, p: { ...s.p, mana: mana({ C: 5 }) } };
    expect(counters(use(rich, 'clockwork_beast', 'p', { xVal: 2 }))).toBe(6);
    expect(counters(use(rich, 'clockwork_beast', 'p', { xVal: 5 }))).toBe(7);
    expect(act({ ...rich, phase: 'MAIN_1' }, 'ACTIVATE_ABILITY', { who: 'p', iid: 'clockwork_beast', xVal: 2 }).stack).toHaveLength(0);
  });

  it('has its counters when Animate Dead returns it', () => {
    const empty = table({});
    const s = resolve({ ...empty, p: { ...empty.p, gy: [{ ...data('clockwork_beast'), iid: 'clockwork_beast' }] } }, 'animate_dead', 'p', ['clockwork_beast']);
    expect(counters(s)).toBe(7);
  });
});

describe('@engine Combat with corrected keywords', () => {
  it('Juggernaut and Moorish Cavalry in Holy Armor kill each other', () => {
    let s = table({ pBf: [real('juggernaut', 'p')], oBf: [real('moorish_cavalry', 'o')] });
    s = resolve(s, 'holy_armor', 'o', ['moorish_cavalry']);
    s = advanceTo(fight(s, 'juggernaut', 'moorish_cavalry'), 'MAIN_2');
    expect([...s.p.bf, ...s.o.bf]).toHaveLength(0);
  });
});

describe('@engine Regeneration against destroy effects', () => {
  const wall = (over = {}) => real('living_wall', 'p', { regenerating: true, ...over });

  it.each([['shatter'], ['disenchant'], ['desert_twister'], ['divine_offering']])('saves Living Wall from %s', id => {
    const s = resolve(table({ pBf: [wall()] }), id, 'o', ['living_wall']);
    expect(find(s, 'living_wall')).toMatchObject({ tapped: true, regenerating: false });
  });

  it("saves it from Nevinyrral's Disk", () => {
    let s = table({ pBf: [wall()], oBf: [real('nevinyrral_disk', 'o'), real('savannah_lions', 'o')] });
    s = use({ ...s, o: { ...s.o, mana: mana({ C: 1 }) } }, 'nevinyrral_disk', 'o');
    expect(find(s, 'living_wall')).toBeDefined();
    expect(s.o.bf).toHaveLength(0);
  });

  it.each([['crumble'], ['shatterstorm'], ['wrath_of_god']])('does not save it from %s, which forbids it', id => {
    expect(find(resolve(table({ pBf: [wall()] }), id, 'o', ['living_wall']), 'living_wall')).toBeUndefined();
  });

  it('saves nothing once it is used up', () => {
    const once = resolve(table({ pBf: [wall()] }), 'shatter', 'o', ['living_wall']);
    expect(find(resolve(once, 'shatter', 'o', ['living_wall']), 'living_wall')).toBeUndefined();
  });
});

describe('@engine AI aims at what it can hit', () => {
  const casts = (hand, pBf, oBf = []) => {
    const lands = ['mountain', 'plains'].flatMap(id => [0, 1].map(n => real(id, 'o', { iid: `${id}${n}` })));
    const s = table({ oBf: [...lands, ...oBf], oHand: [real(hand, 'o')], pBf, active: 'o', phase: 'MAIN_1' });
    return aiDecide(s).find(a => a.type === 'CAST_SPELL');
  };

  it('keeps Shatter when the player has no artifact', () => {
    expect(casts('shatter', [real('white_knight', 'p')])).toBeUndefined();
  });
  it('aims Shatter at the artifact, not at a stronger creature', () => {
    expect(casts('shatter', [real('hill_giant', 'p'), real('living_wall', 'p')])?.tgt).toBe('living_wall');
  });
  it('reaches artifacts and enchantments that are not creatures', () => {
    expect(casts('shatter', [real('jayemdae_tome', 'p')])?.tgt).toBe('jayemdae_tome');
    expect(casts('disenchant', [real('pestilence', 'p')])?.tgt).toBe('pestilence');
  });
});
