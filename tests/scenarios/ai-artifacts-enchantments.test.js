/**
 * @module-tag engine
 */
// The AI casting artifacts and enchantments, and using them. One rule per card
// in permanentTargets, planSweep and planPaidAbility (AI.js).
import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { aiDecide, buildTapActions } from '../../src/engine/AI.js';
import { getCardById } from '../../src/data/cards.js';
import { makeState, makeCreature, makeLand } from '../../src/engine/__tests__/_factory.js';

const real = (id, iid = id, over = {}) => ({ ...getCardById(id), iid, controller: 'o', tapped: false, ...over });
const lands = (color, n) => Array.from({ length: n }, (_, i) => makeLand(`${color}${i}`, { controller: 'o', produces: [color], tapped: false }));
const mine = (iid, over = {}) => makeCreature(iid, { controller: 'o', summoningSick: false, tapped: false, ...over });
const yours = (iid, over = {}) => makeCreature(iid, { controller: 'p', summoningSick: false, tapped: false, ...over });
const white = { oppArch: { id: 'DELENIA', profileId: 'DELENIA' } };

const board = over => makeState({ active: 'o', ...over });
const plan = s => aiDecide(s).filter(a => ['CAST_SPELL', 'ACTIVATE_ABILITY'].includes(a.type));
const first = s => plan(s)[0];
/** Plays the AI's main phase out, planning again after each spell or ability as the duel does. */
function playOut(s) {
  for (let i = 0; i < 12; i++) {
    let next = s;
    for (const a of aiDecide(s)) {
      if (a.type === 'PASS_PRIORITY' || a.type === 'RESOLVE_STACK') continue;
      next = duelReducer(next, a);
      if (next.stack.length) break;
    }
    if (!next.stack.length) return next;
    s = duelReducer(next, { type: 'RESOLVE_STACK' });
  }
  throw new Error('The AI never finished its main phase.');
}

describe('@engine Scenario: the AI casts mana artifacts', () => {
  it('first, and pays for a bigger spell with them the same turn', () => {
    const s = board({ oHand: [real('hill_giant'), real('mox_ruby'), real('sol_ring')], oBf: lands('R', 2) });
    const done = playOut(s);
    expect(done.o.bf.map(c => c.id)).toEqual(expect.arrayContaining(['mox_ruby', 'sol_ring', 'hill_giant']));
    expect(done.o.hand).toEqual([]);
  });

  it('casts Black Lotus and holds it until a spell needs it', () => {
    const done = playOut(board({ oHand: [real('black_lotus')], oBf: lands('R', 1) }));
    expect(done.o.bf.map(c => c.id)).toContain('black_lotus');
    expect(done.o.gy).toEqual([]);
  });

  it('does not sacrifice Black Lotus for a cheap spell', () => {
    expect(buildTapActions(board({ oBf: [real('black_lotus')] }), 'R').affordable).toBe(false);
  });

  it('taps no artifact whose mana would only burn', () => {
    const s = board({ oBf: [real('sol_ring'), real('mox_jet'), ...lands('U', 1)] });
    expect(buildTapActions(s, 'U').tapActions.map(a => a.iid)).toEqual(['U0']);
  });
});

describe('@engine Scenario: the AI casts enchantments when they help', () => {
  it('Crusade with white creatures, not without', () => {
    const s = over => board({ oHand: [real('crusade')], ...over });
    expect(first(s({ oBf: [...lands('W', 2), mine('knight', { color: 'W' })] }))).toMatchObject({ iid: 'crusade' });
    expect(first(s({ oBf: lands('W', 2) }))).toBeUndefined();
    expect(first(s({ oBf: lands('W', 2), pBf: [yours('knight', { color: 'W' })] }))).toBeUndefined();
  });

  it('Holy Strength on its own creature, even for the cautious white opponent', () => {
    const s = board({ ...white, oHand: [real('holy_strength')], oBf: [...lands('W', 1), mine('bear')], pBf: [yours('ogre')] });
    expect(first(s)).toMatchObject({ iid: 'holy_strength', tgt: 'bear' });
    expect(playOut(s).o.bf.find(c => c.iid === 'bear').enchantments).toHaveLength(1);
  });

  it('Control Magic on your best creature', () => {
    const s = board({ oHand: [real('control_magic')], oBf: lands('U', 4), pBf: [yours('small', { power: 1, toughness: 1 }), yours('big', { power: 6, toughness: 6 })] });
    expect(playOut(s).o.bf.map(c => c.iid)).toContain('big');
  });

  it('Animate Dead on the best creature in either graveyard', () => {
    const s = board({ oHand: [real('animate_dead')], oBf: lands('B', 2) });
    s.o.gy = [mine('dragon', { power: 5, toughness: 5 })];
    s.p.gy = [yours('small', { power: 1, toughness: 1 })];
    expect(first(s)).toMatchObject({ iid: 'animate_dead', tgt: 'dragon' });
    expect(playOut(s).o.bf.map(c => c.iid)).toContain('dragon');
  });

  it('Raging River once it has two creatures to attack with, and only one of them', () => {
    const s = (n, more = []) => board({ oHand: [real('raging_river')], oBf: [...lands('R', 2), ...['bear', 'wolf'].slice(0, n).map(iid => mine(iid)), ...more] });
    expect(first(s(2))).toMatchObject({ iid: 'raging_river' });
    expect(first(s(1))).toBeUndefined();
    expect(first(s(2, [real('raging_river', 'river')]))).toBeUndefined();
  });

  it('keeps a card it has no rule for', () => {
    expect(first(board({ oHand: [real('seeker')], oBf: [...lands('W', 4), mine('bear')], pBf: [yours('ogre')] }))).toBeUndefined();
    expect(first(board({ oHand: [real('relic_barrier')], oBf: lands('R', 2) }))).toBeUndefined();
  });
});

describe("@engine Scenario: the AI plans around the player's Kismet", () => {
  const kismet = real('kismet', 'kismet', { controller: 'p' });
  /** What it casts, without and with Kismet in play. Everything it tries has to work. */
  const casts = position => [[], [kismet]].map(pBf => {
    const s = board({ ...position, pBf: [...pBf, ...(position.pBf ?? [])] });
    const all = aiDecide(s);
    all.reduce((state, a) => {
      const next = duelReducer(state, a);
      if (a.type === 'CAST_SPELL') expect(next.stack.some(i => i.card.iid === a.iid)).toBe(true);
      return a.type === 'CAST_SPELL' ? duelReducer(next, { type: 'RESOLVE_STACK' }) : next;
    }, s);
    return all.filter(a => a.type === 'CAST_SPELL').map(a => a.iid);
  });

  it('counts no mana from a land it has just played', () => {
    expect(casts({ oHand: [real('mountain'), real('hill_giant')], oBf: lands('R', 3) })).toEqual([['hill_giant'], []]);
    expect(casts({ oHand: [real('mountain'), real('hill_giant')], oBf: lands('R', 4) })).toEqual([['hill_giant'], ['hill_giant']]);
  });

  it('nor from a Mox', () => {
    expect(casts({ oHand: [real('mox_ruby'), real('hill_giant')], oBf: lands('R', 3) })).toEqual([['mox_ruby', 'hill_giant'], ['mox_ruby']]);
  });

  it('keeps Ball Lightning, which could not attack', () => {
    expect(casts({ oHand: [real('ball_lightning')], oBf: lands('R', 3) })).toEqual([['ball_lightning'], []]);
  });
});

describe('@engine Scenario: the AI uses its artifacts and Pestilence', () => {
  it('Icy Manipulator taps your best blocker before it attacks', () => {
    const s = board({ oBf: [real('icy_manipulator'), ...lands('R', 1), mine('bear')], pBf: [yours('small', { power: 1, toughness: 1 }), yours('big', { power: 5, toughness: 5 })] });
    expect(playOut(s).p.bf.find(c => c.iid === 'big').tapped).toBe(true);
  });

  it('Jayemdae Tome draws with spare mana', () => {
    const s = board({ oBf: [real('jayemdae_tome'), ...lands('R', 4)] });
    s.o.lib = lands('R', 10).map((c, i) => ({ ...c, iid: `lib${i}`, controller: undefined }));
    expect(first(s)).toMatchObject({ type: 'ACTIVATE_ABILITY', iid: 'jayemdae_tome' });
  });

  it('keeps the mana for a counterspell instead', () => {
    const s = board({ oHand: [real('counterspell')], oBf: [real('jayemdae_tome'), ...lands('U', 4)] });
    s.o.lib = lands('R', 10);
    expect(first(s)).toBeUndefined();
  });

  it('Disrupting Scepter makes you discard, unless your hand is empty', () => {
    const s = hand => board({ pHand: hand, oBf: [real('disrupting_scepter'), ...lands('R', 3)] });
    expect(playOut(s([yours('held')])).p.hand).toEqual([]);
    expect(first(s([]))).toBeUndefined();
  });

  it('Rod of Ruin finishes a creature with one toughness left, or hits you', () => {
    const s = pBf => board({ pBf, oBf: [real('rod_of_ruin'), ...lands('R', 3)] });
    expect(first(s([yours('hurt', { toughness: 3, damage: 2 })]))).toMatchObject({ tgt: 'hurt' });
    expect(first(s([yours('fine', { toughness: 3 })]))).toMatchObject({ tgt: 'p' });
  });

  it("Nevinyrral's Disk waits a turn, then sweeps a board that is ahead", () => {
    const pBf = ['a', 'b', 'c'].map(iid => yours(iid, { power: 4, toughness: 4 }));
    const s = sick => board({ pBf, oBf: [real('nevinyrral_disk', 'disk', { summoningSick: sick }), ...lands('R', 1)] });
    expect(first(s(true))).toBeUndefined();
    expect(playOut(s(false)).p.bf).toEqual([]);
  });

  it("Nevinyrral's Disk stays quiet while the AI is ahead", () => {
    const s = board({ pBf: [yours('a')], oBf: [real('nevinyrral_disk', 'disk'), ...lands('R', 1), mine('x'), mine('y')] });
    expect(first(s)).toBeUndefined();
  });

  it('Pestilence clears small creatures and stops there', () => {
    const pBf = ['a', 'b'].map(iid => yours(iid, { power: 2, toughness: 2 }));
    const done = playOut(board({ pBf, oBf: [real('pestilence'), ...lands('B', 5)] }));
    expect(done.p.bf).toEqual([]);
    expect(done.o.life).toBe(18);
  });

  it('Pestilence wins the duel when it can, but never kills the AI first', () => {
    const s = (p, o) => board({ pLife: p, oLife: o, oBf: [real('pestilence'), ...lands('B', 3)] });
    const lives = (p, o) => { const st = s(p, o); return { ...st, p: { ...st.p, life: p }, o: { ...st.o, life: o } }; };
    expect(playOut(lives(3, 5)).over).toMatchObject({ winner: 'o' });
    expect(first(lives(3, 3))).toBeUndefined();
  });
});
