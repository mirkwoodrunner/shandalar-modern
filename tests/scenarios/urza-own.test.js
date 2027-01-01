/**
 * @module-tag engine
 */
// Urza's block, the cards with a rule of their own (docs/URZA_PLAN.md step 4). One test for each rule.

import { describe, expect, it } from 'vitest';
import { getPow, getTou, isCre } from '../../src/engine/DuelCore.js';
import { advanceTo, answer, at, cast, casts, find, go, ids, mine, resolve, theirs, use } from './_table.js';

const table = (cards, more = {}) => at({ p: cards.filter(id => !id.startsWith('o-')).map(id => mine(id)), o: cards.filter(id => id.startsWith('o-')).map(id => theirs(id.slice(2))), ...more });
const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const play = (cards, id, tgt = null, more = {}) => casts(table(cards, { hand: [id] }), `p-${id}`, tgt, more);

describe('Urza block: white', () => {
  it('flickers a permanent, which comes back new', () => {
    const s = play(['grizzly_bears'], 'flicker', 'p-grizzly_bears');
    expect([ids(s.p.bf), find(s, 'p-grizzly_bears').summoningSick]).toEqual([['p-grizzly_bears'], true]);
  });

  it('destroys all lands or all creatures, as chosen', () => {
    const s = play(['forest', 'o-grizzly_bears'], 'catastrophe');
    expect(ids(answer(s, 'lands').p.bf)).toEqual([]);
    expect(ids(answer(s, 'creatures').o.bf)).toEqual([]);
  });

  it('deals the damage to Pariah\'s creature', () => {
    let s = play(['craw_wurm'], 'pariah', 'p-craw_wurm');
    s = use({ ...s, o: { ...s.o, bf: [theirs('prodigal_sorcerer')] } }, 'o-prodigal_sorcerer', 'p', {}, 'o');
    expect([s.p.life, find(s, 'p-craw_wurm').damage]).toEqual([20, 1]);
  });

  it('keeps life at 1 with Worship and a creature', () => {
    const bolt = cards => casts(table(cards, { hand: ['lightning_bolt'], pLife: 2 }), 'p-lightning_bolt', 'p');
    expect([bolt(['worship', 'grizzly_bears']).p.life, bolt(['worship']).p.life]).toEqual([1, -1]);
  });

  it('animates enchantments with Opalescence and sacrifices a Griffin without one', () => {
    const s = play(['crusade', 'tethered_griffin'], 'opalescence');
    expect([isCre(find(s, 'p-crusade')), size(s, 'p-crusade')]).toEqual([true, [3, 3]]);
    const alone = casts(table(['tethered_griffin'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'o');
    expect(ids(alone.p.bf)).toEqual([]);
  });

  it('brings enchantments back, an Aura only onto something that it can enchant', () => {
    const back = cards => casts(table(cards, { hand: ['replenish'], pGy: [mine('crusade'), mine('holy_strength')] }), 'p-replenish', null);
    const s = answer(back(['grizzly_bears']), 'p-grizzly_bears');
    expect(size(s, 'p-grizzly_bears')).toEqual([3, 4]);
    expect(ids(back([]).p.gy).sort()).toEqual(['p-holy_strength', 'p-replenish']);
  });

  it('takes a creature\'s abilities until end of turn, or until a creature spell is cast', () => {
    expect(size(play(['o-serra_angel'], 'humble', 'o-serra_angel'), 'o-serra_angel')).toEqual([0, 1]);
    let s = use(table(['soul_sculptor', 'o-serra_angel'], { hand: ['grizzly_bears'] }), 'p-soul_sculptor', 'o-serra_angel', { abilityId: 'soul_sculptor_sculpt' });
    expect(isCre(find(s, 'o-serra_angel'))).toBe(false);
    expect(isCre(find(cast(s, 'p-grizzly_bears'), 'o-serra_angel'))).toBe(true);
  });

  it('exiles Waylay\'s Knights at the cleanup step', () => {
    const s = play([], 'waylay');
    expect(s.p.bf).toHaveLength(3);
    expect(advanceTo(s, 'UPKEEP').p.bf).toEqual([]);
  });

  it('gets the card that Academy Rector is traded for', () => {
    let s = casts(table(['academy_rector'], { hand: ['lightning_bolt'] }), 'p-lightning_bolt', 'p-academy_rector');
    s.p.lib = [mine('crusade'), ...s.p.lib];
    s = answer(answer(s, 'yes'), 'p-crusade');
    expect([ids(s.p.bf), ids(s.p.exile)]).toEqual([['p-crusade'], ['p-academy_rector']]);
  });
});
