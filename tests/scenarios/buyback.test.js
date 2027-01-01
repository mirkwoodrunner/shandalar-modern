/**
 * @module-tag engine
 */
// Buyback, and the cards of Tempest, Stronghold and Exodus that have it (docs/SYSTEMS.md S36.5).

import { describe, expect, it } from 'vitest';
import { getPow, getTou, isCre, isLand, parseMana, withBuyback } from '../../src/engine/DuelCore.js';
import { computeCharacteristics } from '../../src/engine/layers.js';
import { aiDecide } from '../../src/engine/AI.js';
import { PHASE } from '../../src/engine/phases.js';
import { advanceTo, at, cast, casts, find, go, known, many, mine, resolve, theirs } from './_table.js';

const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const words = (s, iid) => computeCharacteristics(find(s, iid), s).keywords;
const names = list => list.map(c => c.id ?? c.tokenId);
const back = (s, id) => names(s.p.hand).includes(id);
const spent = (before, after) => Object.values(before.p.mana).reduce((a, b) => a + b, 0) - Object.values(after.p.mana).reduce((a, b) => a + b, 0);

describe('Buyback', () => {
  it('costs more, and the spell returns to its owner\'s hand as it resolves', () => {
    const s = at({ hand: ['whispers_of_the_muse'] });
    const [plain, bought] = [casts(s, 'p-whispers_of_the_muse'), casts(s, 'p-whispers_of_the_muse', null, { buyback: [] })];
    expect([back(plain, 'whispers_of_the_muse'), names(plain.p.gy), spent(s, plain)]).toEqual([false, ['whispers_of_the_muse'], 1]);
    expect([back(bought, 'whispers_of_the_muse'), bought.p.hand.length, bought.p.gy, spent(s, bought)]).toEqual([true, 2, [], 6]);
    const poor = { ...s, p: { ...s.p, mana: { ...s.p.mana, W: 0, B: 0, R: 0, G: 0, C: 0, U: 5 } } };
    expect(cast(poor, 'p-whispers_of_the_muse', null, { buyback: [] }).stack).toEqual([]);
  });

  it('goes to the graveyard if it is countered, or if its target is gone', () => {
    const s = cast(at({ hand: ['searing_touch'], oHand: ['counterspell', 'unsummon'], o: [theirs('hill_giant')] }), 'p-searing_touch', 'o-hill_giant', { buyback: [] });
    const answered = (id, tgt) => resolve(cast({ ...s, priorityWindow: true }, id, tgt, {}, 'o'));
    for (const after of [answered('o-counterspell', s.stack[0].id), answered('o-unsummon', 'o-hill_giant')]) expect([back(after, 'searing_touch'), names(after.p.gy)]).toEqual([false, ['searing_touch']]);
  });

  it('asks for a land, life or cards', () => {
    const pay = (id, buyback, tgt = null, more = {}) => casts(at({ hand: [id, 'forest', 'swamp'], p: [mine('mountain')], o: [theirs('hill_giant'), theirs('island')], ...more }), `p-${id}`, tgt, { buyback });
    const stampede = pay('pegasus_stampede', ['p-mountain']);
    expect([back(stampede, 'pegasus_stampede'), names(stampede.p.bf), names(stampede.p.gy)]).toEqual([true, ['pegasus'], ['mountain']]);
    expect([back(pay('slaughter', [], 'o-hill_giant'), 'slaughter'), pay('slaughter', [], 'o-hill_giant').p.life]).toEqual([true, 16]);
    const flood = pay('flowstone_flood', [], 'o-island');
    expect([back(flood, 'flowstone_flood'), flood.p.hand.length, flood.p.life]).toEqual([true, 2, 17]);
    const refused = [pay('pegasus_stampede', []), pay('pegasus_stampede', ['p-forest']), pay('slaughter', [], 'o-hill_giant', { pLife: 4 })];
    expect(refused.map(s => s.p.hand.length)).toEqual([3, 3, 3]);

    const shocked = cast(at({ active: 'o', oHand: ['shock'], hand: ['forbid', 'forest', 'swamp'] }), 'o-shock', 'p', {}, 'o');
    const forbidden = resolve(cast({ ...shocked, priorityWindow: true }, 'p-forbid', shocked.stack[0].id, { buyback: ['p-forest', 'p-swamp'] }));
    expect([names(forbidden.p.hand), names(forbidden.p.gy), forbidden.p.life]).toEqual([['forbid'], ['forest', 'swamp'], 20]);
  });

  it('costs {2} less with Memory Crystal', () => {
    const price = (id, ...crystals) => Object.values(parseMana(withBuyback({ ...known(id), controller: 'p' }, at({ p: crystals })))).reduce((a, b) => a + b, 0);
    const crystal = mine('memory_crystal');
    expect([price('allay'), price('allay', crystal), price('lab_rats', ...many(crystal, 2)), price('mind_peel', crystal)]).toEqual([5, 3, 1, 3]);
  });
});

describe('Spells with Buyback', () => {
  it.each([
    ['allay', { o: ['moat'] }, 'o-moat', s => s.o.bf.length, 0],
    ['brush_with_death', {}, null, s => [s.p.life, s.o.life], [22, 18]],
    ['capsize', { o: ['forest'] }, 'o-forest', s => names(s.o.hand), ['forest']],
    ['constant_mists', {}, null, s => s.fogActive, true],
    ['elvish_fury', { p: ['grizzly_bears'] }, 'p-grizzly_bears', s => size(s, 'p-grizzly_bears'), [4, 4]],
    ['evincars_justice', { p: ['hill_giant'], o: ['grizzly_bears'] }, null, s => [s.p.life, s.o.life, names([...s.p.bf, ...s.o.bf])], [18, 18, ['hill_giant']]],
    ['fanning_the_flames', {}, 'o', s => s.o.life, 16, { xVal: 4 }],
    ['lab_rats', {}, null, s => names(s.p.bf), ['rat']],
    ['mind_games', { o: ['forest'] }, 'o-forest', s => s.o.bf[0].tapped, true],
    ['mind_peel', { oHand: ['forest'] }, 'o', s => s.o.hand.length, 0],
    ['reaping_the_rewards', {}, null, s => s.p.life, 22],
    ['seething_anger', { p: ['grizzly_bears'] }, 'p-grizzly_bears', s => size(s, 'p-grizzly_bears'), [5, 2]],
    ['shattering_pulse', { o: ['sol_ring'] }, 'o-sol_ring', s => s.o.bf.length, 0],
    ['worthy_cause', { p: ['craw_wurm'] }, null, s => [s.p.life, s.p.bf.length], [24, 0], { additionalCostIid: 'p-craw_wurm' }],
  ])('%s', (id, { p = [], o = [], oHand = [] }, tgt, look, expected, more) => {
    expect(look(casts(at({ hand: [id], p: p.map(x => mine(x)), o: o.map(x => theirs(x)), oHand }), `p-${id}`, tgt, more))).toEqual(expected);
  });

  it('keeps a creature from attacking, or makes it attack', () => {
    const turn = (id, more = {}) => casts(at({ active: 'o', phase: PHASE.UPKEEP, hand: [id], o: [theirs('hill_giant')], ...more }), `p-${id}`, 'o-hill_giant');
    const attacks = s => go(advanceTo(s, PHASE.COMBAT_ATTACKERS), { type: 'DECLARE_ATTACKER', iid: 'o-hill_giant' }).attackers;
    expect([attacks(turn('change_of_heart')), advanceTo(turn('imps_taunt'), PHASE.COMBAT_ATTACKERS).attackers]).toEqual([[], ['o-hill_giant']]);
  });

  it('returns the top creature card for a turn with Corpse Dance', () => {
    const s = casts(at({ hand: ['corpse_dance'], pGy: [mine('hill_giant'), mine('craw_wurm'), mine('shock')] }), 'p-corpse_dance');
    expect([names(s.p.bf), words(s, 'p-craw_wurm')]).toEqual([['craw_wurm'], ['HASTE']]);
    const end = resolve(advanceTo(s, PHASE.END));
    expect([end.p.bf, names(end.p.exile)]).toEqual([[], ['craw_wurm']]);
  });

  it('makes a creature of a land with Verdant Touch, as a permanent effect', () => {
    const s = advanceTo(casts(at({ hand: ['verdant_touch'], p: [mine('forest')] }), 'p-verdant_touch', 'p-forest'), PHASE.END);
    const next = advanceTo(s, PHASE.UPKEEP);
    expect([isCre(find(next, 'p-forest')), isLand(find(next, 'p-forest')), size(next, 'p-forest')]).toEqual([true, true, [2, 2]]);
  });

  it('changes a word until end of turn with Whim of Volrath', () => {
    const s = casts(at({ hand: ['whim_of_volrath'], p: [mine('bog_wraith')] }), 'p-whim_of_volrath', 'p-bog_wraith', { hack: { place: 'walk:SWAMPWALK', to: 'Island' }, buyback: [] });
    expect([words(s, 'p-bog_wraith'), back(s, 'whim_of_volrath')]).toEqual([['ISLANDWALK'], true]);
    const next = advanceTo(s, PHASE.UPKEEP);
    expect([words(next, 'p-bog_wraith'), find(next, 'p-bog_wraith').text]).toEqual([['SWAMPWALK'], known('bog_wraith').text]);
  });
});

describe('the AI with Buyback', () => {
  const lands = (id, n) => many(theirs(id), n);
  /** What it casts with this hand, as [target, what it gives for the buyback or null, X]. */
  const plays = (id, { o = [], p = [], hand = [], priorityWindow = false, ...more }) => {
    const spell = aiDecide({ ...at({ active: 'o', mana: 0, o, p: p.map(x => mine(x)), oHand: [id, ...hand], ...more }), priorityWindow }).find(a => a.type === 'CAST_SPELL' && a.iid === `o-${id}`);
    return spell ? [spell.tgt, spell.buyback ?? null, spell.xVal] : null;
  };

  it.each([
    ['pays for it if it can', 'lab_rats', { o: lands('swamp', 5) }, [null, [], null]],
    ['casts it without, if it can\'t', 'lab_rats', { o: lands('swamp', 4) }, [null, null, null]],
    ['casts another spell first', 'lab_rats', { o: lands('swamp', 5), hand: ['hypnotic_specter'] }, [null, null, null]],
    ['returns the best permanent', 'capsize', { o: lands('island', 6), p: ['forest', 'craw_wurm'] }, ['p-craw_wurm', [], null]],
    ['takes a smaller X for it', 'fanning_the_flames', { o: lands('mountain', 9) }, ['p', [], 4]],
    ['takes the bigger X to win', 'fanning_the_flames', { o: lands('mountain', 9), pLife: 6 }, ['p', null, 7]],
    ['gives up a land if it has enough', 'pegasus_stampede', { o: lands('plains', 6) }, [null, ['o-plains-0'], null]],
    ['keeps its last lands', 'pegasus_stampede', { o: lands('plains', 3) }, [null, null, null]],
    ['keeps its life if that is low', 'slaughter', { o: lands('swamp', 4), p: ['craw_wurm'], oLife: 9 }, ['p-craw_wurm', null, null]],
    ['keeps Whispers of the Muse in its own turn', 'whispers_of_the_muse', { o: lands('island', 6) }, null],
    ['dances with a big creature', 'corpse_dance', { o: lands('swamp', 5), oGy: [theirs('craw_wurm')] }, [null, [], null]],
    ['takes back the best creature card', 'disturbed_burial', { o: lands('swamp', 5), oGy: [theirs('grizzly_bears'), theirs('craw_wurm'), theirs('shock')] }, ['o-craw_wurm', [], null]],
    ['helps a creature that nobody can block', 'seething_anger', { o: [...lands('mountain', 4), theirs('grizzly_bears'), theirs('wind_drake')], p: ['hill_giant'] }, ['o-wind_drake', [], null]],
    ['turns a land into a creature', 'verdant_touch', { o: lands('forest', 5) }, ['o-forest-0', [], null]],
  ])('%s', (_, id, board, expected) => expect(plays(id, board)).toEqual(expected));

  it('plays them in the player\'s turn', () => {
    const turn = (id, phase, more) => plays(id, { active: 'p', phase, priorityWindow: true, ...more });
    expect(turn('whispers_of_the_muse', PHASE.END, { o: lands('island', 6) })).toEqual([null, [], null]);
    expect(turn('anoint', PHASE.COMBAT_AFTER_BLOCKERS, { o: [...lands('plains', 4), theirs('craw_wurm')], p: ['force_of_nature'], fights: [['p-force_of_nature', 'o-craw_wurm']] })).toEqual(null);
    expect(turn('anoint', PHASE.COMBAT_AFTER_BLOCKERS, { o: [...lands('plains', 4), theirs('hill_giant')], p: ['hill_giant'], fights: [['p-hill_giant', 'o-hill_giant']] })).toEqual(['o-hill_giant', [], null]);
    expect(turn('change_of_heart', PHASE.UPKEEP, { o: lands('plains', 4), p: ['craw_wurm'] })).toEqual(['p-craw_wurm', [], null]);
    expect(turn('imps_taunt', PHASE.UPKEEP, { o: [...lands('swamp', 5), theirs('craw_wurm')], p: ['hill_giant'] })).toEqual(['p-hill_giant', [], null]);
    expect(turn('imps_taunt', PHASE.UPKEEP, { o: [...lands('swamp', 5), theirs('grizzly_bears')], p: ['hill_giant'] })).toBe(null);
  });
});
