/**
 * @module-tag engine
 */
// tests/scenarios/duel-playtest-fixes.test.js
// Reports from playing the Godot version: three Auras that did nothing, damage
// that went to the wrong blocker, and an AI that threw creatures away.

import { describe, it, expect } from 'vitest';
import { duelReducer, getBF, getPow, getTou, hurt, tapPermanent } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { PHASE } from '../../src/engine/phases.js';
import { getCardById } from '../../src/data/cards.js';
import { makeState, makeCreature, makeLand, usualDamage } from '../../src/engine/__tests__/_factory.js';

const real = (id, iid, controller, over = {}) => ({
  ...getCardById(id), iid, controller, tapped: false, summoningSick: false, attacking: false, blocking: null,
  damage: 0, counters: {}, eotBuffs: [], enchantments: [], ...over,
});
const aura = (id, controller) => ({ iid: `aura-${id}`, name: getCardById(id).name, mod: { ...getCardById(id).mod }, controller, cardData: getCardById(id), enterTs: 1 });
const advanceTo = (s, phase) => {
  for (let i = 0; i < 12 && s.phase !== phase; i++) s = usualDamage(duelReducer(s, { type: 'ADVANCE_PHASE' }));
  return s;
};

describe('@engine Scenario: Backfire', () => {
  const setUp = (auraOwner, over) => makeState({ oBf: [makeCreature('bear', { controller: 'o', enchantments: [aura('backfire', auraOwner)], ...over })] });

  it('sends combat damage back to the creature\'s controller', () => {
    let s = { ...setUp('p'), phase: PHASE.COMBAT_ATTACKERS, active: 'o' };
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'bear' });
    s = advanceTo(s, PHASE.COMBAT_END);
    expect(s.p.life).toBe(18);
    expect(s.o.life).toBe(18);
  });

  it('counts damage from an ability too', () => {
    const s = hurt(setUp('p'), 'p', 1, 'Bear', { sourceIid: 'bear', sourceType: 'creature' });
    expect([s.p.life, s.o.life]).toEqual([19, 19]);
  });

  it('only protects the player who controls it', () => {
    const s = hurt(setUp('o'), 'p', 2, 'Bear', { sourceIid: 'bear', sourceType: 'creature' });
    expect([s.p.life, s.o.life]).toEqual([18, 20]);
  });

  it('ignores life gained', () => {
    const s = hurt(setUp('p'), 'p', -3, 'Bear', { sourceIid: 'bear', sourceType: 'creature' });
    expect([s.p.life, s.o.life]).toEqual([23, 20]);
  });
});

describe('@engine Scenario: Spirit Shackle', () => {
  const shackled = over => makeCreature('ogre', { controller: 'p', power: 3, toughness: 5, enchantments: [aura('spirit_shackle', 'o')], ...over });

  it('puts one -0/-2 counter on a creature that attacks, once the attackers are final', () => {
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'p', pBf: [shackled()] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'ogre' });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'ogre' });
    expect(getTou(getBF(s, 'ogre'), s)).toBe(5);
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'ogre' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    expect(getBF(s, 'ogre').counters.M0M2).toBe(1);
    expect([getPow(getBF(s, 'ogre'), s), getTou(getBF(s, 'ogre'), s)]).toEqual([3, 3]);
  });

  it('leaves a creature alone that attacks without tapping', () => {
    let s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'p', pBf: [shackled({ keywords: ['VIGILANCE'] })] });
    s = duelReducer(s, { type: 'DECLARE_ATTACKER', iid: 'ogre' });
    s = duelReducer(s, { type: 'ADVANCE_PHASE' });
    expect(getTou(getBF(s, 'ogre'), s)).toBe(5);
  });

  it('counts any other tapping, and kills at 0 toughness', () => {
    const s = tapPermanent(makeState({ pBf: [shackled({ toughness: 2 })] }), 'p', 'ogre');
    expect(getBF(s, 'ogre')).toBeNull();
    expect(s.p.gy.some(c => c.iid === 'ogre')).toBe(true);
  });

  it('does not loop on a creature that taps to regenerate', () => {
    const base = makeState({ pBf: [shackled({ damage: 5, regenerating: true })] });
    const s = duelReducer({ ...base, phase: PHASE.COMBAT_ATTACKERS, active: 'p' }, { type: 'ADVANCE_PHASE' });
    expect(getBF(s, 'ogre')?.damage ?? 0).toBeLessThanOrEqual(5);
  });
});

describe('@engine Scenario: Aspect of Wolf', () => {
  const forests = (n, controller) => Array.from({ length: n }, (_, i) => makeLand(`${controller}f${i}`, { controller, subtype: 'Basic Forest' }));
  it.each([[0, 2, 2], [1, 2, 3], [4, 4, 4], [5, 4, 5]])('with %i Forests a 2/2 is %i/%i', (n, power, toughness) => {
    // The Aura's controller counts, not the creature's.
    const s = makeState({ pBf: forests(n, 'p'), oBf: [makeCreature('bear', { controller: 'o', enchantments: [aura('aspect_of_wolf', 'p')] }), ...forests(6, 'o')] });
    expect([getPow(getBF(s, 'bear'), s), getTou(getBF(s, 'bear'), s)]).toEqual([power, toughness]);
  });
});

describe('@engine Scenario: the usual division of damage among several blockers', () => {
  function fight(attacker, blockers) {
    let s = makeState({ phase: PHASE.COMBAT_BLOCKERS, active: 'o', oBf: [{ ...attacker, attacking: true, tapped: true }], pBf: blockers });
    s = { ...s, attackers: [attacker.iid] };
    for (const b of blockers) s = duelReducer(s, { type: 'DECLARE_BLOCKER', blId: b.iid, attId: attacker.iid });
    return advanceTo(s, PHASE.COMBAT_END);
  }

  it('War Mammoth kills the Goblin Raiders, not nothing', () => {
    const s = fight(real('war_mammoth', 'mammoth', 'o'), [real('wall_of_heat', 'wall', 'p'), real('monss_goblin_raiders', 'goblin', 'p')]);
    expect(getBF(s, 'goblin')).toBeNull();
    expect(getBF(s, 'wall')).not.toBeNull();
  });

  it('kills as many blockers as the damage allows', () => {
    const s = fight(makeCreature('giant', { power: 3, toughness: 9 }), ['a', 'b', 'c'].map((iid, i) => makeCreature(iid, { controller: 'p', power: 0, toughness: [3, 1, 2][i] })));
    expect(s.p.bf.map(c => c.iid)).toEqual(['a']);
  });

  it('takes the more expensive of two equals first, and counts damage already taken', () => {
    const cheap = makeCreature('cheap', { controller: 'p', toughness: 2, cmc: 1 });
    const dear = makeCreature('dear', { controller: 'p', toughness: 4, damage: 2, cmc: 5 });
    const s = fight(makeCreature('ogre', { power: 2, toughness: 9 }), [cheap, dear]);
    expect(s.p.bf.map(c => c.iid)).toEqual(['cheap']);
  });
});

describe('@engine Scenario: AI attacks and blocks with some sense', () => {
  const arch = profileId => ({ oppArch: { id: profileId, profileId } });
  const attackers = (oBf, pBf, profile = 'KARAG', p = {}) => {
    const s = makeState({ phase: PHASE.COMBAT_ATTACKERS, active: 'o', oBf, pBf });
    return aiDecide({ ...s, p: { ...s.p, ...p }, ...arch(profile) }).filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid);
  };
  const giants = ['g1', 'g2'].map(iid => real('hill_giant', iid, 'p'));

  it('red keeps Goblin King and small goblins home from two Hill Giants', () => {
    expect(attackers([real('goblin_king', 'king', 'o'), real('monss_goblin_raiders', 'raiders', 'o')], giants)).toEqual([]);
  });

  it('red still attacks an open board, and past tapped blockers', () => {
    expect(attackers([real('goblin_hero', 'hero', 'o')], [])).toEqual(['hero']);
    expect(attackers([real('goblin_hero', 'hero', 'o')], giants.map(g => ({ ...g, tapped: true })))).toEqual(['hero']);
  });

  it('goblins with mountainwalk go, while the King that gives it stays', () => {
    const mountain = makeLand('mt', { controller: 'p', name: 'Mountain', subtype: 'Basic Mountain' });
    expect(attackers([real('goblin_king', 'king', 'o'), real('monss_goblin_raiders', 'raiders', 'o')], [...giants, mountain])).toEqual(['raiders']);
  });

  it('everyone attacks when the blockers cannot stop enough of it', () => {
    const goblins = ['a', 'b', 'c'].map(iid => real('goblin_hero', iid, 'o'));
    expect(attackers(goblins, giants, 'KARAG', { life: 2 })).toHaveLength(3);
  });

  it.each(['GENERIC', 'DELENIA', 'XYLOS', 'MORTIS', 'KARAG', 'SYLVARA', 'ARZAKON'])('%s never attacks with 0 power', profile => {
    expect(attackers([real('birds_of_paradise', 'birds', 'o'), real('camel', 'camel', 'o')], [], profile)).toEqual([]);
  });

  const blocks = (oBf, attacker, life) => {
    const s = makeState({ phase: PHASE.COMBAT_BLOCKERS, active: 'p', oBf, pBf: [{ ...attacker, attacking: true, tapped: true }] });
    return aiDecide({ ...s, attackers: [attacker.iid], o: { ...s.o, life }, ...arch('KARAG') })
      .filter(a => a.type === 'DECLARE_BLOCKER').map(a => a.blId);
  };

  it('does not throw Goblin King in front of a Hill Giant at 16 life', () => {
    expect(blocks([real('goblin_king', 'king', 'o')], real('hill_giant', 'giant', 'p'), 16)).toEqual([]);
  });

  it('gives up the cheapest creature, not the King, when the hit would kill', () => {
    expect(blocks([real('goblin_king', 'king', 'o'), real('monss_goblin_raiders', 'raiders', 'o')], real('hill_giant', 'giant', 'p'), 3)).toEqual(['raiders']);
  });
});

describe('@engine Scenario: AI aims its burn', () => {
  /** What each spell in the AI's hand is aimed at, with this many Mountains. */
  const aims = (spells, pBf, life = 16, lands = spells.length) => {
    const s = makeState({
      phase: PHASE.MAIN_1, active: 'o', pBf,
      oHand: spells.map((id, i) => real(id, `spell${i}`, 'o')),
      oBf: Array.from({ length: lands }, (_, i) => makeLand(`m${i}`, { controller: 'o', name: 'Mountain', subtype: 'Basic Mountain', produces: ['R'], tapped: false })),
    });
    return aiDecide({ ...s, landsPlayed: 1, p: { ...s.p, life }, oppArch: { id: 'KARAG', profileId: 'KARAG' } })
      .filter(a => a.type === 'CAST_SPELL').map(a => a.tgt);
  };
  const giant = real('hill_giant', 'giant', 'p');

  it('at the best creature it can kill', () => {
    expect(aims(['lightning_bolt'], [real('monss_goblin_raiders', 'raiders', 'p'), giant])).toEqual(['giant']);
  });

  it('at a small creature only if that one does something', () => {
    expect(aims(['lightning_bolt'], [real('monss_goblin_raiders', 'raiders', 'p')])).toEqual(['p']);
    expect(aims(['lightning_bolt'], [real('prodigal_sorcerer', 'tim', 'p')])).toEqual(['tim']);
  });

  it('at the player when nothing dies from it, or when they are low on life', () => {
    expect(aims(['lightning_bolt'], [real('war_mammoth', 'mammoth', 'p', { toughness: 4 })])).toEqual(['p']);
    expect(aims(['lightning_bolt'], [giant], 6)).toEqual(['p']);
  });

  it('never two spells of one plan at the same creature', () => {
    expect(aims(['lightning_bolt', 'chain_lightning'], [giant]).sort()).toEqual(['giant', 'p']);
  });

  it('not at a creature with protection from red', () => {
    expect(aims(['lightning_bolt'], [real('hill_giant', 'giant', 'p', { protection: ['red'] })])).toEqual(['p']);
  });

  it('without spending a big X on a small creature', () => {
    expect(aims(['fireball'], [real('grizzly_bears', 'bear', 'p')], 16, 8)).toEqual(['p']);
    expect(aims(['fireball'], [real('grizzly_bears', 'bear', 'p')], 16, 4)).toEqual(['bear']);
  });
});
