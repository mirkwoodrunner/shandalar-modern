/**
 * @module-tag engine
 */
// Spirit Link: "Whenever enchanted creature deals damage, you gain that much
// life." "You" is the aura's controller, whoever has the creature.
import { describe, it, expect } from 'vitest';
import { duelReducer, hurt, hurtCreature } from '../../src/engine/DuelCore.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState, makeCreature, usualDamage } from '../../src/engine/__tests__/_factory.js';

const link = controller => ({ iid: `link-${controller}`, name: 'Spirit Link', mod: { spiritLink: true }, controller, enterTs: 0 });
/** The opponent's 3/3 with `links` on it. */
const beast = (links, over = {}) => makeCreature('beast', { controller: 'o', power: 3, toughness: 3, enchantments: links, ...over });

function attack(att, blocker) {
  let s = { ...makeState({ active: 'o', phase: PHASE.COMBAT_BLOCKERS, oBf: [{ ...att, attacking: true }], pBf: blocker ? [blocker] : [] }), attackers: [att.iid] };
  if (blocker) s = duelReducer(s, { type: 'DECLARE_BLOCKER', blId: blocker.iid, attId: att.iid });
  while (s.phase !== PHASE.COMBAT_DAMAGE) s = duelReducer(s, { type: 'ADVANCE_PHASE' });
  return usualDamage(s);
}
const lives = s => [s.p.life, s.o.life];

describe('@engine Scenario: Spirit Link pays whoever cast it', () => {
  it('your link on an attacker that hits you', () => {
    expect(lives(attack(beast([link('p')])))).toEqual([20, 20]);
    expect(lives(attack(beast([link('p')], { keywords: ['FIRST_STRIKE'] })))).toEqual([20, 20]);
  });

  it('their link on their own attacker', () => {
    expect(lives(attack(beast([link('o')])))).toEqual([17, 23]);
  });

  it('one link from each player', () => {
    expect(lives(attack(beast([link('p'), link('o')])))).toEqual([20, 23]);
  });

  it('a blocked attacker, and what tramples over', () => {
    const wall = () => makeCreature('wall', { controller: 'p', power: 0, toughness: 2 });
    expect(lives(attack(beast([link('p')]), wall()))).toEqual([23, 20]); // all 3 damage, not only what kills it
    expect(lives(attack(beast([link('p')], { keywords: ['TRAMPLE'] }), wall()))).toEqual([22, 20]);
  });

  it.each([false, true])('a 6/6 blocked by toughness 2 pays all 6, also by two of them (triggers on the stack: %s)', triggersOnStack => {
    const mine = makeCreature('wurm', { controller: 'p', power: 6, toughness: 6, enchantments: [link('p')], attacking: true });
    for (const count of [1, 2]) {
      const blockers = Array.from({ length: count }, (_, i) => makeCreature(`bear${i}`, { controller: 'o', power: 2, toughness: 2 }));
      const start = makeState({ active: 'p', phase: PHASE.COMBAT_BLOCKERS, pBf: [mine], oBf: blockers });
      let s = { ...start, ruleset: { ...start.ruleset, triggersOnStack }, attackers: ['wurm'] };
      for (const b of blockers) s = duelReducer(s, { type: 'DECLARE_BLOCKER', blId: b.iid, attId: 'wurm' });
      for (let i = 0; i < 12 && (s.phase !== PHASE.COMBAT_DAMAGE || s.stack.length); i++) {
        s = usualDamage(duelReducer({ ...s, priorityWindow: false }, { type: s.stack.length ? 'RESOLVE_STACK' : 'ADVANCE_PHASE' }));
      }
      expect([lives(s), s.o.bf.length]).toEqual([[26, 20], 0]);
    }
  });

  it('a linked blocker', () => {
    const blocker = makeCreature('mine', { controller: 'p', power: 2, toughness: 5, enchantments: [link('o')] });
    expect(lives(attack(beast([]), blocker))).toEqual([20, 22]);
  });

  it('damage outside combat', () => {
    const s = makeState({ oBf: [beast([link('p')])], pBf: [makeCreature('mine', { controller: 'p' })] });
    expect(lives(hurt(s, 'p', 1, 'Beast', { sourceIid: 'beast', sourceType: 'creature' }))).toEqual([20, 20]);
    expect(lives(hurtCreature(s, 'mine', 1, 'Beast', { sourceIid: 'beast', sourceType: 'creature' }))).toEqual([21, 20]);
  });

  it('comes too late for a player the damage kills', () => {
    const s = makeState({ oBf: [beast([link('p')])] });
    s.p.life = 3;
    const dead = hurt(s, 'p', 3, 'Beast', { sourceIid: 'beast', sourceType: 'creature' });
    expect(dead.over).toMatchObject({ winner: 'o' });
    expect(dead.p.life).toBe(0);
  });
});
