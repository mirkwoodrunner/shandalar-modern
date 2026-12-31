/**
 * @module-tag engine
 */
// When the AI casts pump spells (pumpTarget) and "destroy all" sorceries (heldInMain), in AI.js.
import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, makeCreature, makeLand } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'o', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [], ...over,
});
const lands = (color, n) => Array.from({ length: n }, (_, i) => makeLand(`${color}${i}`, { controller: 'o', produces: [color] }));
const creature = (iid, controller, power, toughness, over = {}) => makeCreature(iid, { controller, power, toughness, ...over });
const sylvara = { id: 'SYLVARA', profileId: 'SYLVARA' };

const casts = s => aiDecide(s).filter(a => a.type === 'CAST_SPELL').map(a => [a.iid, a.tgt]);
const main = over => ({ ...makeState({ active: 'o', ...over }), oppArch: sylvara });

/** After blocks. `blocks` maps each blocker to its attacker. */
function combat({ active, attackers, blocks = {}, hand = ['giant_growth'], pBf = [], oBf = [], pLife = 20 }) {
  const s = makeState({ active, phase: PHASE.COMBAT_AFTER_BLOCKERS, oHand: hand.map(id => real(id)), pBf, oBf: [...oBf, ...lands('G', 1), ...lands('W', 1)] });
  const place = c => ({ ...c, attacking: attackers.includes(c.iid), tapped: attackers.includes(c.iid), blocking: blocks[c.iid] ?? null });
  return {
    ...s, oppArch: sylvara, attackers, blockers: blocks, priorityWindow: active === 'p',
    p: { ...s.p, life: pLife, bf: s.p.bf.map(place) }, o: { ...s.o, bf: s.o.bf.map(c => (c.type === 'Land' ? c : place(c))) },
  };
}

describe('@engine Scenario: the AI holds Giant Growth until it matters', () => {
  it('not in a main phase, where it also used to tap the elf it pumped', () => {
    const s = main({ oHand: [real('giant_growth')], oBf: [real('llanowar_elves')] });
    expect(casts(s)).toEqual([]);
    expect(casts({ ...s, phase: PHASE.MAIN_2 })).toEqual([]);
  });

  it('and still spends that mana on another spell', () => {
    expect(casts(main({ oHand: [real('giant_growth'), real('llanowar_elves')], oBf: lands('G', 1) }))).toEqual([['llanowar_elves', null]]);
  });

  it('casts it on a blocked attacker that then wins, and the engine agrees', () => {
    const s = combat({ active: 'o', attackers: ['mine'], blocks: { yours: 'mine' }, oBf: [creature('mine', 'o', 2, 2)], pBf: [creature('yours', 'p', 3, 3)] });
    expect(casts(s)).toEqual([['giant_growth', 'mine']]);
    let done = s;
    for (const a of aiDecide(s)) done = duelReducer(done, a);
    done = duelReducer(done, { type: 'ADVANCE_PHASE' });
    expect(done.o.bf.map(c => c.iid)).toContain('mine');
    expect(done.p.bf.map(c => c.iid)).not.toContain('yours');
  });

  it('casts it on a blocker in your turn', () => {
    const s = combat({ active: 'p', attackers: ['yours'], blocks: { mine: 'yours' }, oBf: [creature('mine', 'o', 2, 2)], pBf: [creature('yours', 'p', 3, 3)] });
    expect(casts(s)).toEqual([['giant_growth', 'mine']]);
  });

  it('casts it against two blockers at once', () => {
    const s = combat({ active: 'o', attackers: ['mine'], blocks: { a: 'mine', b: 'mine' }, oBf: [creature('mine', 'o', 3, 3)], pBf: [creature('a', 'p', 2, 2), creature('b', 'p', 2, 2)] });
    expect(casts(s)).toEqual([['giant_growth', 'mine']]);
  });

  it('keeps it when the fight is already won, or lost either way', () => {
    const fight = (power, toughness) => combat({ active: 'o', attackers: ['mine'], blocks: { yours: 'mine' }, oBf: [creature('mine', 'o', 4, 4)], pBf: [creature('yours', 'p', power, toughness)] });
    expect(casts(fight(1, 1))).toEqual([]);
    expect(casts(fight(9, 9))).toEqual([]);
  });

  it('keeps it when another blocker already kills the attacker', () => {
    const s = combat({ active: 'p', attackers: ['yours'], blocks: { big: 'yours', small: 'yours' }, oBf: [creature('big', 'o', 5, 9), creature('small', 'o', 1, 9)], pBf: [creature('yours', 'p', 3, 3)] });
    expect(casts(s)).toEqual([]);
  });

  it('casts it on an unblocked attacker only to win the duel', () => {
    const s = pLife => combat({ active: 'o', attackers: ['mine'], oBf: [creature('mine', 'o', 2, 2)], pLife });
    expect(casts(s(5))).toEqual([['giant_growth', 'mine']]);
    expect(casts(s(6))).toEqual([]);
    expect(casts(s(2))).toEqual([]);
  });

  it('casts Righteousness on a blocker, never on an attacker', () => {
    const fight = active => combat({
      active, hand: ['righteousness'], attackers: [active === 'o' ? 'mine' : 'yours'], blocks: active === 'o' ? { yours: 'mine' } : { mine: 'yours' },
      oBf: [creature('mine', 'o', 2, 2)], pBf: [creature('yours', 'p', 3, 3)],
    });
    expect(casts(fight('p'))).toEqual([['righteousness', 'mine']]);
    expect(casts(fight('o'))).toEqual([]);
  });
});

describe('@engine Scenario: the AI casts a sweeper only when you lose more', () => {
  it('Tranquility', () => {
    const s = over => main({ oHand: [real('tranquility')], ...over, oBf: [...lands('G', 3), ...(over.oBf ?? [])] });
    expect(casts(s({}))).toEqual([]);
    expect(casts(s({ pBf: [creature('bear', 'p', 2, 2)] }))).toEqual([]);
    expect(casts(s({ oBf: [real('crusade')] }))).toEqual([]);
    expect(casts(s({ pBf: [real('crusade', 'p')] }))).toEqual([['tranquility', null]]);
  });

  it('Wrath of God', () => {
    const s = over => main({ oHand: [real('wrath_of_god')], ...over, oBf: [...lands('W', 4), ...(over.oBf ?? [])] });
    expect(casts(s({}))).toEqual([]);
    expect(casts(s({ oBf: [creature('mine', 'o', 5, 5)], pBf: [creature('yours', 'p', 1, 1)] }))).toEqual([]);
    // One ordinary creature isn't worth the card. A large one is.
    expect(casts(s({ pBf: [creature('yours', 'p', 2, 2)] }))).toEqual([]);
    expect(casts(s({ pBf: [creature('yours', 'p', 6, 6)] }))).toEqual([['wrath_of_god', null]]);
  });

  it('and casts something else instead of saving the mana for it', () => {
    const s = main({ oHand: [real('tranquility'), real('grizzly_bears')], oBf: lands('G', 3) });
    expect(casts(s)).toEqual([['grizzly_bears', null]]);
  });
});
