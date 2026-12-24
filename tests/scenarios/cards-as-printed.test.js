/**
 * @module-tag engine
 */
// Cards the engine used to play differently from what they say. How each plays from the
// player's seat is in src/session/__tests__/cardSupport.test.js ("as printed"). This
// has what that can't reach: the AI's side, and what happens around the edges.

import { describe, expect, it } from 'vitest';
import { duelReducer, resolveEff } from '../../src/engine/DuelCore.js';
import { CARD_DB } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeCreature, makeLand, makeStackItem, makeState } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'p', over = {}) => ({
  ...CARD_DB.find(c => c.id === id), iid: id, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const withSide = (state, w, more) => ({ ...state, [w]: { ...state[w], ...more } });
const find = (s, iid) => [...s.p.bf, ...s.o.bf].find(c => c.iid === iid);
const ids = zone => zone.map(c => c.iid);

describe('@engine Cards as printed', () => {
  it('Island Sanctuary: the AI skips its draw without being asked', () => {
    const base = makeState({ phase: PHASE.UPKEEP, active: 'o', turn: 3, oBf: [real('island_sanctuary', 'o')] });
    const s = duelReducer(withSide(base, 'o', { lib: [makeLand('l1')], hand: [] }), { type: 'ADVANCE_PHASE' });
    expect([s.pendingChoice ?? null, s.o.hand.length, s.o.islandSanctuaryProtected]).toEqual([null, 0, true]);
  });

  it('Bazaar of Baghdad: the AI discards by itself', () => {
    const base = makeState({ phase: PHASE.MAIN_1, active: 'o', oBf: [real('bazaar_of_baghdad', 'o')] });
    const s = resolveEff(withSide(base, 'o', { lib: [makeLand('l1'), makeLand('l2')], hand: [makeLand('h1'), makeLand('h2')] }),
      makeStackItem({ ...real('bazaar_of_baghdad', 'o'), effect: 'bazaarActivate' }, 'o'));
    expect([s.pendingCleanupDiscard ?? null, s.o.hand.length, s.o.gy.length]).toEqual([null, 1, 3]);
  });

  it('Natural Selection: the AI leaves the cards as they are', () => {
    const base = withSide(makeState({ phase: PHASE.MAIN_1, active: 'o' }), 'p', { lib: [makeLand('l1'), makeLand('l2')] });
    const s = resolveEff(base, makeStackItem(real('natural_selection', 'o'), 'o', ['p']));
    expect([s.pendingChoice ?? null, ids(s.p.lib)]).toEqual([null, ['l1', 'l2']]);
  });

  it('Old Man of the Sea: the creature goes back once it is stronger than he is', () => {
    const base = makeState({ phase: PHASE.MAIN_1, active: 'p', pBf: [real('old_man_of_the_sea', 'p', { tapped: true })], oBf: [makeCreature('bear', { controller: 'o', power: 2, toughness: 2 })] });
    const taken = resolveEff(base, makeStackItem({ ...real('old_man_of_the_sea'), effect: 'oldManSteal' }, 'p', ['bear']));
    expect(find(taken, 'bear').controller).toBe('p');
    const grown = duelReducer({ ...taken, stack: [makeStackItem(real('giant_growth'), 'p', ['bear'])] }, { type: 'RESOLVE_STACK' });
    expect(find(grown, 'bear').controller).toBe('o');
  });

  it('Sleight of Mind: a card gets its printed words back when it leaves the battlefield', () => {
    const base = makeState({ phase: PHASE.MAIN_1, active: 'p', oBf: [real('white_knight', 'o')] });
    const reworded = resolveEff(base, { ...makeStackItem(real('sleight_of_mind'), 'p', ['white_knight']), fromColor: 'B', toColor: 'R' });
    expect(find(reworded, 'white_knight').protection).toEqual(['red']);
    const back = resolveEff(reworded, makeStackItem(real('unsummon'), 'p', ['white_knight']));
    expect(back.o.hand[0]).toMatchObject({ iid: 'white_knight', protection: ['black'] });
  });

  it('Fork: a countered copy leaves nothing behind', () => {
    const bolt = makeStackItem(real('lightning_bolt'), 'p', ['o']);
    const base = { ...makeState({ phase: PHASE.MAIN_1, active: 'p' }), stack: [bolt] };
    const forked = resolveEff(base, makeStackItem(real('fork'), 'p', [bolt.id]));
    expect(forked.stack.map(i => [i.card.name, i.card.color, Boolean(i.isCopy)])).toEqual([['Lightning Bolt', 'R', false], ['Lightning Bolt', 'R', true]]);
    const countered = resolveEff(forked, makeStackItem(real('counterspell', 'o'), 'o', [forked.stack[1].id]));
    expect([countered.stack.length, countered.p.gy]).toEqual([1, []]);
  });

  it("Nettling Imp: can't be used on your own turn, or once attackers are declared", () => {
    const use = (active, phase) => duelReducer(
      makeState({ phase, active, pBf: [real('nettling_imp')], oBf: [makeCreature('bear', { controller: 'o', summoningSick: false })] }),
      { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'nettling_imp', tgt: 'bear' },
    ).stack.length;
    expect([use('o', PHASE.UPKEEP), use('p', PHASE.UPKEEP), use('o', PHASE.COMBAT_AFTER_ATTACKERS)]).toEqual([1, 0, 0]);
  });

  it('Jade Statue: only during combat', () => {
    const use = phase => {
      const base = makeState({ phase, active: 'p', pBf: [real('jade_statue')] });
      return duelReducer(withSide(base, 'p', { mana: { ...base.p.mana, C: 2 } }), { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'jade_statue' }).stack.length;
    };
    expect([use(PHASE.MAIN_1), use(PHASE.COMBAT_BEGIN)]).toEqual([0, 1]);
  });

  it("Uncle Istvan: a creature's ability can't hurt him either, but a spell can", () => {
    const base = makeState({ phase: PHASE.MAIN_1, active: 'o', pBf: [real('uncle_istvan')], oBf: [real('prodigal_sorcerer', 'o')] });
    const pinged = resolveEff(base, makeStackItem({ ...real('prodigal_sorcerer', 'o'), effect: 'ping' }, 'o', ['uncle_istvan']));
    expect(find(pinged, 'uncle_istvan').damage).toBe(0);
    expect(find(resolveEff(base, makeStackItem(real('lightning_bolt', 'o'), 'o', ['uncle_istvan'])), 'uncle_istvan')).toBeUndefined();
  });

  it("Mishra's Factory: works for either player, and counts as an artifact creature", () => {
    const base = makeState({ phase: PHASE.MAIN_1, active: 'o', oBf: [real('mishrass_factory', 'o')] });
    const s = duelReducer(withSide(base, 'o', { mana: { ...base.o.mana, C: 1 } }), { type: 'ACTIVATE_ABILITY', who: 'o', iid: 'mishrass_factory', abilityId: 'factory_animate' });
    expect(find(s, 'mishrass_factory').typeEff).toMatch(/Artifact.*Creature|Creature.*Artifact/);
    expect(s.o.mana.C).toBe(0);
  });
});
