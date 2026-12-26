/**
 * @module-tag engine
 */
// The AI using what its creatures can do (planTapper, planPump, planTakeOff), Drain Life and Berserk, in AI.js. And
// the cards that had the wrong ability: Vampire Bats, Fire Drake, Dragon Whelp and Merfolk Assassin.
import { describe, it, expect } from 'vitest';
import { duelReducer, getPow, getTou, recomputeTypeEffects } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, makeCreature, makeLand } from '../../src/engine/__tests__/_factory.js';

const real = (id, controller = 'o', over = {}) => ({
  ...getCardById(id), iid: id, controller, tapped: false, summoningSick: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [], ...over,
});
const lands = (color, n) => Array.from({ length: n }, (_, i) => makeLand(`${color}${i}`, { controller: 'o', produces: [color] }));
const yours = (power, toughness, iid = 'yours', over = {}) => makeCreature(iid, { controller: 'p', power, toughness, ...over });
const board = over => {
  const s = makeState({ active: 'o', ...over });
  return recomputeTypeEffects({ ...s, oppArch: { id: 'SYLVARA', profileId: 'SYLVARA' }, p: { ...s.p, life: over.pLife ?? 20 }, o: { ...s.o, life: over.oLife ?? 20 } });
};
const theirTurn = over => ({ ...board({ active: 'p', phase: PHASE.MAIN_1, ...over }), priorityWindow: true });

/** After blocks. `blocks` maps each blocker to its attacker. */
function combat({ attackers, blocks = {}, active = 'o', ...over }) {
  const s = board({ active, phase: PHASE.COMBAT_AFTER_BLOCKERS, ...over });
  const place = c => (c.type === 'Land' ? c
    : { ...c, attacking: attackers.includes(c.iid), tapped: attackers.includes(c.iid), blocking: blocks[c.iid] ?? null });
  return { ...s, attackers, blockers: blocks, priorityWindow: active === 'p', p: { ...s.p, bf: s.p.bf.map(place) }, o: { ...s.o, bf: s.o.bf.map(place) } };
}
const uses = s => aiDecide(s).filter(a => ['ACTIVATE_ABILITY', 'CAST_SPELL'].includes(a.type)).map(a => [a.iid, a.tgt]);
/** The AI acts until it is done, and everything resolves. */
function playOut(s) {
  for (let i = 0; i < 30; i++) {
    let ns = s;
    for (const a of aiDecide(s)) if (!['RESOLVE_STACK', 'PASS_PRIORITY'].includes(a.type) && !ns.stack.length) ns = duelReducer(ns, a);
    if (!ns.stack.length) return s;
    while (ns.stack.length) ns = duelReducer(ns, { type: 'RESOLVE_STACK' });
    s = ns;
  }
  throw new Error('The AI never stopped.');
}
const size = (s, iid) => { const c = [...s.o.bf, ...s.p.bf].find(x => x.iid === iid); return c && [getPow(c, s), getTou(c, s)]; };
const strike = s => duelReducer({ ...s, priorityWindow: false }, { type: 'ADVANCE_PHASE' });

describe('@engine Scenario: the AI taps creatures for their ability', () => {
  it('Clockwork Beast is wound up again in the upkeep, once that is worth a turn', () => {
    const wound = (left, mana, phase = PHASE.UPKEEP) => {
      const s = playOut(board({ phase, oBf: [real('clockwork_beast', 'o', { counters: { P1P0: left } }), ...lands('U', mana)] }));
      const [beast, ...rest] = s.o.bf;
      return [beast.counters.P1P0, beast.tapped, rest.filter(l => l.tapped).length];
    };
    expect([wound(2, 6), wound(1, 4), wound(5, 6), wound(2, 2)]).toEqual([[7, true, 5], [5, true, 4], [5, false, 0], [2, false, 0]]);
  });

  it('Royal Assassin destroys the best tapped creature, before its damage', () => {
    const s = theirTurn({ phase: PHASE.COMBAT_AFTER_ATTACKERS, oBf: [real('royal_assassin')],
      pBf: [yours(2, 2, 'small', { tapped: true }), yours(5, 5, 'big', { tapped: true }), yours(9, 9, 'home')] });
    expect(uses(s)).toEqual([['royal_assassin', 'big']]);
    expect(playOut(s).p.bf.map(c => c.iid)).toEqual(['small', 'home']);
    expect(uses(theirTurn({ oBf: [real('royal_assassin', 'o', { summoningSick: true })], pBf: [yours(5, 5, 'big', { tapped: true })] }))).toEqual([]);
  });

  it('Prodigal Sorcerer kills what it can, and else hurts the player at the end of their turn', () => {
    const at = (phase, pBf = []) => uses(theirTurn({ phase, oBf: [real('prodigal_sorcerer')], pBf }));
    expect(at(PHASE.UPKEEP, [yours(2, 1), yours(3, 3, 'big')])).toEqual([['prodigal_sorcerer', 'yours']]);
    expect(at(PHASE.MAIN_1, [yours(3, 3)])).toEqual([]);
    expect(at(PHASE.END, [yours(3, 3)])).toEqual([['prodigal_sorcerer', 'p']]);
    expect(at(PHASE.COMBAT_AFTER_BLOCKERS, [yours(3, 3, 'hurt', { damage: 2 })])).toEqual([['prodigal_sorcerer', 'hurt']]);
  });

  it('Orcish Artillery counts what it costs', () => {
    const at = (oLife, pLife, pBf) => uses(theirTurn({ oBf: [real('orcish_artillery')], oLife, pLife, pBf }));
    expect(at(20, 20, [yours(2, 2)])).toEqual([['orcish_artillery', 'yours']]);
    expect(at(8, 20, [yours(2, 2)])).toEqual([]);
    expect(at(4, 2, [])).toEqual([['orcish_artillery', 'p']]);
    expect(at(3, 2, [])).toEqual([]);
  });

  it('in its own turn too, and they stay home for it', () => {
    expect(uses(board({ phase: PHASE.MAIN_1, oBf: [real('prodigal_sorcerer')], pBf: [yours(2, 1)] }))).toEqual([['prodigal_sorcerer', 'yours']]);
    const attack = oBf => aiDecide(board({ phase: PHASE.COMBAT_ATTACKERS, oBf, pBf: [real('island', 'p')] })).filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid);
    expect(attack([real('prodigal_sorcerer'), real('grizzly_bears'), real('pirate_ship')])).toEqual(['grizzly_bears', 'pirate_ship']);
  });
});

describe('@engine Scenario: the AI pumps its creatures in combat', () => {
  it('Shivan Dragon, unblocked, with all its mana', () => {
    const s = playOut(combat({ attackers: ['shivan_dragon'], oBf: [real('shivan_dragon'), ...lands('R', 4)] }));
    expect(strike(s).p.life).toBe(11);
  });

  it('Frozen Shade only as far as its fight gets better', () => {
    const fight = (n, foe) => combat({ attackers: ['frozen_shade'], blocks: { yours: 'frozen_shade' }, oBf: [real('frozen_shade'), ...lands('B', n)], pBf: [foe] });
    expect(size(playOut(fight(3, yours(2, 2))), 'frozen_shade')).toEqual([2, 3]);
    expect(uses(fight(3, yours(9, 9)))).toEqual([]);
  });

  it('a wall in the player\'s turn, and Holy Armor', () => {
    const wall = combat({ active: 'p', attackers: ['yours'], blocks: { wall_of_fire: 'yours' }, oBf: [real('wall_of_fire'), ...lands('R', 3)], pBf: [yours(2, 3)] });
    expect(size(playOut(wall), 'wall_of_fire')).toEqual([3, 5]);
    const armor = combat({ active: 'p', attackers: ['yours'], blocks: { grizzly_bears: 'yours' }, pBf: [yours(3, 3)],
      oBf: [real('grizzly_bears', 'o', { enchantments: [{ ...real('holy_armor') }] }), real('holy_armor'), ...lands('W', 2)] });
    const s = playOut(armor);
    expect(strike(s).o.bf.map(c => c.iid)).toContain('grizzly_bears');
  });

  it('keeps the mana for a counterspell, and no more than a dragon can take', () => {
    expect(uses(combat({ attackers: ['wall'], oHand: [real('counterspell')], oBf: [real('fire_drake', 'o', { iid: 'wall' }), ...lands('U', 2), makeLand('v', { controller: 'o', produces: ['R'] })] })))
      .toEqual([['wall', null]]);
    const both = Array.from({ length: 2 }, (_, i) => makeLand(`v${i}`, { controller: 'o', produces: ['U', 'R'] }));
    expect(uses(combat({ attackers: ['fire_drake'], oHand: [real('counterspell')], oBf: [real('fire_drake'), ...both] }))).toEqual([]);
    const whelp = playOut(combat({ attackers: ['dragon_whelp'], oBf: [real('dragon_whelp'), ...lands('R', 6)] }));
    expect(size(whelp, 'dragon_whelp')).toEqual([5, 3]);
  });

  it('Goblin Balloon Brigade flies over blockers without flying', () => {
    const s = pBf => uses(board({ phase: PHASE.MAIN_1, oBf: [real('goblin_balloon_brigade'), ...lands('R', 1)], pBf }));
    expect(s([yours(2, 2)])).toEqual([['goblin_balloon_brigade', null]]);
    expect(s([])).toEqual([]);
    expect(s([yours(2, 2, 'bird', { keywords: ['FLYING'] })])).toEqual([]);
  });
});

describe('@engine Scenario: spells the AI never cast', () => {
  it('Drain Life, with only black mana for X', () => {
    const drain = oBf => playOut(board({ phase: PHASE.MAIN_1, oHand: [real('drain_life')], oBf, oLife: 10 }));
    expect([drain(lands('B', 5)).p.life, drain(lands('B', 5)).o.life]).toEqual([17, 13]);
    expect(drain([...lands('B', 3), ...lands('R', 4)]).p.life).toBe(18);
    expect(drain([...lands('B', 1), ...lands('R', 4)]).p.life).toBe(20);
  });

  it('Berserk to win, on a blocked attacker as well', () => {
    const go = (over, pLife) => uses(combat({ attackers: ['craw_wurm'], oHand: [real('berserk')], oBf: [real('craw_wurm'), ...lands('G', 1)], pLife, ...over }));
    expect(go({}, 12)).toEqual([['berserk', 'craw_wurm']]);
    expect(go({}, 13)).toEqual([]);
    expect(go({ pBf: [yours(1, 2)], blocks: { yours: 'craw_wurm' } }, 10)).toEqual([['berserk', 'craw_wurm']]);
    const won = playOut(combat({ attackers: ['craw_wurm'], oHand: [real('berserk')], oBf: [real('craw_wurm'), ...lands('G', 1)], pLife: 12 }));
    expect(strike(won).over?.winner).toBe('o');
  });

  it('Berserk to be rid of an attacker, if there is life to spare', () => {
    const go = oLife => uses(combat({ active: 'p', attackers: ['yours'], oHand: [real('berserk')], oBf: lands('G', 1), oLife, pBf: [yours(4, 4)] }));
    expect(go(20)).toEqual([['berserk', 'yours']]);
    expect(go(12)).toEqual([]);
  });
});

describe('@engine Scenario: abilities as printed', () => {
  const RICH = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
  const pump = (id, times) => {
    const s = board({ active: 'p', phase: PHASE.MAIN_1, pBf: [real(id, 'p')] });
    let ns = { ...s, p: { ...s.p, mana: RICH } };
    for (let i = 0; i < times; i++) ns = duelReducer(duelReducer(ns, { type: 'ACTIVATE_ABILITY', who: 'p', iid: id, tgt: null }), { type: 'RESOLVE_STACK' });
    return ns;
  };

  it('Vampire Bats: +1/+0, twice. Fire Drake: +1/+0, once', () => {
    expect([size(pump('vampire_bats', 1), 'vampire_bats'), size(pump('vampire_bats', 5), 'vampire_bats')]).toEqual([[1, 1], [2, 1]]);
    expect(size(pump('fire_drake', 3), 'fire_drake')).toEqual([2, 2]);
  });

  it('Dragon Whelp is sacrificed after the fourth time', () => {
    const end = times => {
      let s = { ...pump('dragon_whelp', times), priorityWindow: false, phase: PHASE.MAIN_2 };
      for (let i = 0; i < 4 && s.turn === pump('dragon_whelp', 0).turn && s.active === 'p'; i++) s = duelReducer({ ...s, priorityWindow: false }, { type: 'ADVANCE_PHASE' });
      return s.p.bf.map(c => c.id);
    };
    expect([end(3), end(4)]).toEqual([['dragon_whelp'], []]);
  });

  it('Merfolk Assassin: a creature with islandwalk, tapped or not', () => {
    const hit = (target, over) => {
      const s = board({ active: 'p', phase: PHASE.MAIN_1, pBf: [real('merfolk_assassin', 'p')], oBf: [real(target, 'o', over)] });
      return duelReducer(duelReducer(s, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'merfolk_assassin', tgt: target }), { type: 'RESOLVE_STACK' }).o.bf.length;
    };
    expect([hit('segovian_leviathan'), hit('grizzly_bears', { tapped: true })]).toEqual([0, 1]);
  });
});
