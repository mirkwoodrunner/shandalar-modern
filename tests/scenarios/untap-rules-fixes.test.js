/**
 * @module-tag engine
 */
// Mana Vault, Basalt Monolith and Nevinyrral's Disk against their printed text.
import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { PHASE } from '../../src/engine/phases.js';
import { getCardById } from '../../src/data/cards.js';
import { makeState, makeCreature, makeLand } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller, over = {}) => ({ ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, counters: {}, ...over });
const lands = (controller, n, color = 'R') => Array.from({ length: n }, (_, i) => makeLand(`${color}${i}`, { controller, produces: [color], tapped: false }));
const run = (s, ...actions) => actions.reduce(duelReducer, s);
const NEXT = { type: 'ADVANCE_PHASE' };
const find = (s, who, iid) => s[who].bf.find(c => c.iid === iid);
/** On to this player's upkeep, from the end of the turn before. */
const upkeepOf = (who, bf) => {
  const other = who === 'p' ? 'o' : 'p';
  let s = makeState({ turn: 3, phase: PHASE.END, active: other, [`${who}Bf`]: bf });
  s = { ...s, p: { ...s.p, lib: lands('p', 9, 'W') }, o: { ...s.o, lib: lands('o', 9, 'W') } };
  for (let i = 0; i < 6 && !(s.active === who && s.phase === PHASE.UPKEEP); i++) s = run(s, NEXT);
  expect([s.active, s.phase]).toEqual([who, PHASE.UPKEEP]);
  return s;
};
const toDraw = s => { const next = run(s, NEXT); expect(next.phase).toBe(PHASE.DRAW); return next; };
const tapped = { tapped: true };

describe('@engine Scenario: Mana Vault', () => {
  it('stays tapped and deals 1 damage at your draw step if you do not pay', () => {
    const s = upkeepOf('p', [real('mana_vault', 'p', tapped), ...lands('p', 4)]);
    expect(find(s, 'p', 'mana_vault').tapped).toBe(true);
    expect(s.pendingUpkeepChoice).toMatchObject({ handlerKey: 'payToUntapSelf', untapCost: '4' });
    const after = toDraw(run(s, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'DECLINE' }));
    expect(find(after, 'p', 'mana_vault').tapped).toBe(true);
    expect(after.p.life).toBe(s.p.life - 1);
  });

  it('untaps for {4} and then does no damage', () => {
    const s = upkeepOf('p', [real('mana_vault', 'p', tapped), ...lands('p', 4)]);
    const taps = lands('p', 4).map(l => ({ type: 'TAP_LAND', who: 'p', iid: l.iid, mana: 'R' }));
    const after = toDraw(run(s, ...taps, { type: 'UPKEEP_CHOICE_RESOLVE', choice: 'PAY' }));
    expect(find(after, 'p', 'mana_vault').tapped).toBe(false);
    expect(after.p.life).toBe(s.p.life);
  });

  it('asks nothing while it is untapped', () => {
    expect(upkeepOf('p', [real('mana_vault', 'p'), ...lands('p', 4)]).pendingUpkeepChoice).toBeNull();
  });

  it('the AI pays when two lands stay untapped, and takes the damage when they would not', () => {
    const rich = toDraw(upkeepOf('o', [real('mana_vault', 'o', tapped), ...lands('o', 6)]));
    expect(find(rich, 'o', 'mana_vault').tapped).toBe(false);
    expect(rich.o.bf.filter(c => c.tapped)).toHaveLength(4);
    expect(rich.o.life).toBe(20);
    const poor = toDraw(upkeepOf('o', [real('mana_vault', 'o', tapped), ...lands('o', 5)]));
    expect(find(poor, 'o', 'mana_vault').tapped).toBe(true);
    expect(poor.o.life).toBe(19);
  });
});

describe('@engine Scenario: Basalt Monolith', () => {
  const untap = { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'basalt_monolith', abilityId: 'basalt_untap' };
  const withMana = (tap, R) => { const s = makeState({ pBf: [real('basalt_monolith', 'p', { tapped: tap })] }); return { ...s, p: { ...s.p, mana: { ...s.p.mana, R } } }; };

  it('stays tapped through the untap step, and hurts nobody', () => {
    const s = upkeepOf('p', [real('basalt_monolith', 'p', tapped), ...lands('p', 1)]);
    expect(find(s, 'p', 'basalt_monolith').tapped).toBe(true);
    expect(s.pendingUpkeepChoice).toBeNull();
    expect(toDraw(s).p.life).toBe(s.p.life);
  });

  it('untaps for {3}, at any time', () => {
    const after = run(withMana(true, 3), untap);
    expect(find(after, 'p', 'basalt_monolith').tapped).toBe(false);
    expect(after.p.mana.R).toBe(0);
  });

  it('takes no mana when it falls short or is already untapped', () => {
    expect(find(run(withMana(true, 2), untap), 'p', 'basalt_monolith').tapped).toBe(true);
    expect(run(withMana(true, 2), untap).p.mana.R).toBe(2);
    expect(run(withMana(false, 3), untap).p.mana.R).toBe(3);
  });

  it('still taps for three', () => {
    expect(run(withMana(false, 0), { type: 'TAP_ART_MANA', who: 'p', iid: 'basalt_monolith' }).p.mana.C).toBe(3);
  });
});

describe('@engine Scenario: a Copy Artifact of Mana Vault', () => {
  it('stays tapped like the original', () => {
    const s = makeState({ pHand: [{ ...getCardById('copy_artifact'), iid: 'copy' }], oBf: [real('mana_vault', 'o')] });
    const cast = run({ ...s, p: { ...s.p, mana: { ...s.p.mana, U: 2 } } }, { type: 'CAST_SPELL', who: 'p', iid: 'copy', tgt: 'mana_vault' }, { type: 'RESOLVE_STACK' });
    expect(find(cast, 'p', 'copy')).toMatchObject({ name: 'Mana Vault', doesNotUntapNormally: true, untapCost: '4' });
  });
});

describe("@engine Scenario: Nevinyrral's Disk", () => {
  const cast = who => {
    const s = makeState({ active: who, [`${who}Hand`]: [{ ...getCardById('nevinyrral_disk'), iid: 'nevinyrral_disk' }] });
    return run({ ...s, [who]: { ...s[who], mana: { ...s[who].mana, C: 5 } } }, { type: 'CAST_SPELL', who, iid: 'nevinyrral_disk' }, { type: 'RESOLVE_STACK' });
  };

  it('enters tapped, so it cannot fire the turn it is cast', () => {
    const s = cast('p');
    expect(find(s, 'p', 'nevinyrral_disk').tapped).toBe(true);
    expect(run(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'nevinyrral_disk' }).stack).toEqual([]);
  });

  it('untaps on your next turn and then sweeps the board', () => {
    const s = upkeepOf('p', [real('nevinyrral_disk', 'p', tapped), makeCreature('bear', { controller: 'p' }), ...lands('p', 1)]);
    expect(find(s, 'p', 'nevinyrral_disk').tapped).toBe(false);
    const fired = run(s, { type: 'TAP_LAND', who: 'p', iid: 'R0', mana: 'R' }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'nevinyrral_disk' }, { type: 'RESOLVE_STACK' });
    expect(fired.p.bf.map(c => c.iid)).toEqual(['R0']);
  });
});
