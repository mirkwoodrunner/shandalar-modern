/**
 * @module-tag engine
 */
// Card scripts (docs/SYSTEMS.md S36): the data is well formed, the pilot cards do what
// they say, the AI uses them, and a script does the same as the code it stands for.

import { describe, expect, it } from 'vitest';
import { makeCreature, makeLand, makeState } from '../../src/engine/__tests__/_factory.js';
import { duelReducer, resolveEff } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { planAbility, spellTargets } from '../../src/engine/aiCards.js';
import { ALL_CARDS, getCardById } from '../../src/data/cards.js';
import { CARD_DB_SCRIPTED } from '../../src/data/cardsScripted.js';
import { scriptErrors } from '../../src/data/cardScripts.js';

const real = (id, controller = 'p', over = {}) => ({
  ...getCardById(id), iid: `${id}_${controller}`, controller, owner: controller, tapped: false, summoningSick: false,
  damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over,
});
const bear = (controller, over = {}) => makeCreature(over.iid ?? `bear_${controller}`, { controller, owner: controller, ...over });
const bird = controller => bear(controller, { iid: `bird_${controller}`, keywords: ['FLYING'] });
const isle = controller => makeLand('isle', { name: 'Island', id: 'island', subtype: 'Island', controller, owner: controller });
const rich = (s, who = 'p') => ({ ...s, [who]: { ...s[who], mana: { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 } } });

/** Lets everything on the stack resolve. */
function settle(s) {
  while (s.stack.length) s = duelReducer(s, { type: 'RESOLVE_STACK' });
  return s;
}
const cast = (s, card, tgt) => settle(duelReducer(rich({ ...s, p: { ...s.p, hand: [card] } }), { type: 'CAST_SPELL', who: 'p', iid: card.iid, tgt }));
const use = (s, card, tgt) => settle(duelReducer(rich(s), { type: 'ACTIVATE_ABILITY', who: 'p', iid: card.iid, tgt }));
const names = list => list.map(c => c.iid);

describe('card scripts', () => {
  it('has no script that says something unknown', () => {
    expect(ALL_CARDS.flatMap(scriptErrors)).toEqual([]);
    expect(scriptErrors({ id: 'x', effect: 'script', steps: [{ op: 'fly' }, { op: 'damage', to: 'target' }] })).toHaveLength(3);
  });

  it.each([
    ['lightning_blast', { oBf: [bear('o')] }, 'bear_o', s => names(s.o.gy).includes('bear_o')],
    ['winters_grasp', { oBf: [isle('o')] }, 'isle', s => names(s.o.gy).includes('isle')],
    ['needle_storm', { pBf: [bear('p')], oBf: [bird('o')] }, null, s => names(s.o.gy).includes('bird_o') && s.p.bf.length === 1],
    ['venerable_monk', {}, null, s => s.p.life === 22 && s.p.bf.length === 1],
  ])('casts %s', (id, board, tgt, done) => {
    expect(done(cast(makeState(board), real(id), tgt))).toBe(true);
  });

  it.each([
    ['bottle_gnomes', null, s => s.p.life === 23 && s.p.gy.length === 1],
    ['mogg_fanatic', 'o', s => s.o.life === 19 && s.p.gy.length === 1],
    ['flowstone_giant', null, s => s.p.bf[0].eotBuffs.some(b => b.power === 2 && b.toughness === -2)],
    ['advance_scout', 'bear_p', s => s.p.bf[1].eotBuffs.some(b => b.keywords?.includes('FIRST_STRIKE'))],
    ['energizer', null, s => s.p.bf[0].counters.P1P1 === 1 && s.p.bf[0].tapped],
  ])('uses %s', (id, tgt, done) => {
    const card = real(id);
    expect(done(use(makeState({ pBf: [card, bear('p')] }), card, tgt))).toBe(true);
  });

  it('keeps the twice-a-turn limit of Pit Imp', () => {
    const imp = real('pit_imp');
    let s = makeState({ pBf: [imp] });
    for (let i = 0; i < 3; i++) s = use(s, imp);
    expect(s.p.bf[0].eotBuffs).toHaveLength(2);
  });

  it('draws for Kingfisher when it dies, and fizzles without a legal target', () => {
    const fisher = real('kingfisher');
    const s = makeState({ pBf: [fisher], pHand: [] });
    const dead = cast({ ...s, p: { ...s.p, lib: [bear('p', { iid: 'drawn' })] } }, real('lightning_blast'), fisher.iid);
    expect(names(dead.p.hand)).toContain('drawn');
    const gone = cast(makeState(), real('winters_grasp'), 'nothing');
    expect(gone.log.some(l => l.text?.includes('fizzles'))).toBe(true);
  });

  it('has the AI hold Mogg Fanatic until the kill is worth it or the Fanatic is lost anyway', () => {
    const board = makeState({ pBf: [bear('p', { power: 1, toughness: 1 })], oBf: [real('mogg_fanatic', 'o')], active: 'o' });
    expect(planAbility(board)).toBeNull();
    const shot = { id: 's', caster: 'p', card: real('terror'), targets: ['mogg_fanatic_o'] };
    expect(planAbility({ ...board, stack: [shot] })).toMatchObject({ type: 'ACTIVATE_ABILITY', targets: ['bear_p'] });
  });

  it('has the AI attack with Pit Imp when it can pay to give it power', () => {
    const board = lands => makeState({ phase: 'COMBAT_ATTACKERS', active: 'o', oBf: [real('pit_imp', 'o'), ...lands] });
    const attacks = s => aiDecide(s).filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid);
    expect(attacks(board([real('swamp', 'o')]))).toEqual(['pit_imp_o']);
    expect(attacks(board([]))).toEqual([]);
  });

  it('lets the AI aim, sweep and use them', () => {
    const theirs = makeState({ pBf: [bear('p', { power: 5, toughness: 1 })], oBf: [real('mogg_fanatic', 'o')], active: 'o' });
    expect(planAbility(theirs)).toMatchObject({ type: 'ACTIVATE_ABILITY', targets: ['bear_p'] });
    const land = isle('p');
    expect(spellTargets(real('winters_grasp', 'o'), makeState({ pBf: [land] }))).toEqual(['isle']);
    expect(spellTargets(real('needle_storm', 'o'), makeState({ oBf: [bird('o')] }))).toBeNull();
    const hurt = makeState({ active: 'o', oHand: [real('lightning_blast', 'o')], oBf: [1, 2, 3, 4].map(n => real('mountain', 'o', { iid: `m${n}` })) });
    const plan = aiDecide({ ...hurt, p: { ...hurt.p, life: 4 } });
    expect(plan).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'CAST_SPELL', tgt: 'p' })]));
  });
});

// The same spell twice: once by its name in the engine's code, once as a script.
describe('a script does what the code does', () => {
  const twin = (id, script) => [real(id), { ...real(id), effect: 'script', ...script }];
  const run = (card, targets, board) => {
    const after = resolveEff(makeState(board), { card, caster: 'p', targets, xVal: 1 });
    return { ...after, log: undefined };
  };
  it.each([
    ['lightning_bolt', ['bear_o'], { aim: 'any', steps: [{ op: 'damage', to: 'target', amount: 3 }] }],
    ['lightning_bolt', ['o'], { aim: 'any', steps: [{ op: 'damage', to: 'target', amount: 3 }] }],
    ['terror', ['bear_o'], { aim: 'creature', steps: [{ op: 'destroy', to: 'target' }] }],
    ['stone_rain', ['isle'], { aim: 'land', steps: [{ op: 'destroy', to: 'target' }] }],
    ['giant_growth', ['bear_o'], { aim: 'creature', steps: [{ op: 'pump', to: 'target', power: 3, toughness: 3 }] }],
  ])('%s on %j', (id, targets, script) => {
    const board = { oBf: [bear('o'), isle('o')] };
    const [coded, scripted] = twin(id, script);
    const { stack: a, ...first } = run(coded, targets, board);
    const { stack: b, ...second } = run(scripted, targets, board);
    expect(second).toEqual(first);
  });
});
