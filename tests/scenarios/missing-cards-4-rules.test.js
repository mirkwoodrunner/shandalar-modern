/**
 * @module-tag engine
 */
// The last cards that the pool listed and the game didn't have: "bands with other", and the ones that bend the game itself.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { bandGroups, castableNow, getPow, getTou, hasBandsWithOther } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { advanceTo, answer, at, cast, casts, find, go, ids, many, mine, resolve, theirs, use } from './_table.js';

const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
const table = s => ids([...s.p.bf, ...s.o.bf]);
const POOR = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
/** Nothing is at random: a flipped card turns over and lands on nothing but its aim. */
const steady = () => vi.spyOn(Math, 'random').mockImplementation((() => { let n = 0; return () => (n = (n + 1) % 1000) / 1e9; })());
afterEach(() => vi.restoreAllMocks());

/** These creatures attack, and are declared one by one. */
const attacking = (cards, more = {}) => {
  const s = at({ phase: PHASE.COMBAT_ATTACKERS, p: cards, ...more });
  return go(s, ...cards.filter(c => c.type.includes('Creature')).map(c => ({ type: 'DECLARE_ATTACKER', iid: c.iid })));
};
const banded = (s, ...iids) => go(s, { type: 'FORM_BAND', iids }).p.bf.filter(c => c.bandId).length;

describe('@engine Scenario: bands with other', () => {
  it.each([['cathedral_of_serra', 'W'], ['seafarers_quay', 'U'], ['unholy_citadel', 'B'], ['mountain_stronghold', 'R'], ['adventurers_guildhouse', 'G']])(
    '%s lets legends band, as long as one is of its color', (land, color) => {
      const legend = (iid, c) => mine('jerrard_of_the_closed_fist', { iid, color: c });
      const other = 'WUBRG'.replace(color, '')[0];
      const s = attacking([mine(land), legend('able', color), legend('b', other), legend('c', other), mine('hill_giant')]);
      expect(hasBandsWithOther(find(s, 'able'), s)).toBe(true);
      expect(hasBandsWithOther(find(s, 'b'), s)).toBe(false);
      expect(banded(s, 'able', 'b', 'c')).toBe(3);
      expect(banded(s, 'b', 'c')).toBe(0);
      expect(banded(s, 'able', 'p-hill_giant')).toBe(0);
      const swamped = attacking([mine(land, { landTypeOverride: 'Swamp' }), legend('able', color), legend('b', other)]);
      expect(banded(swamped, 'able', 'b')).toBe(0);
      expect(getCardById(land).produces).toBeUndefined();
    });

  it('Master of the Hunt breeds wolves that hunt together, and Shelkin Brownie parts them', () => {
    let s = use(use(at({ p: [mine('master_of_the_hunt'), mine('shelkin_brownie')] }), 'p-master_of_the_hunt'), 'p-master_of_the_hunt');
    const wolves = s.p.bf.filter(c => c.name === 'Wolves of the Hunt');
    expect(wolves.map(c => [c.isToken, ...size(s, c.iid)])).toEqual([[true, 1, 1], [true, 1, 1]]);
    expect(bandGroups(wolves, s)).toHaveLength(1);
    s = use(s, 'p-shelkin_brownie', wolves[0].iid);
    expect(wolves.map(c => hasBandsWithOther(find(s, c.iid), s))).toEqual([false, true]);
    // One of them is enough.
    expect(bandGroups(s.p.bf.filter(c => c.isToken), s)[0].able).toHaveLength(1);
    expect(hasBandsWithOther(find(advanceTo(s, PHASE.UPKEEP), wolves[0].iid), s)).toBe(true);
  });

  it('two blockers of the kind let the defender divide the damage, but not one of them with a stranger', () => {
    const wolf = iid => theirs('grizzly_bears', { iid, id: undefined, tokenId: 'wolves_of_the_hunt', name: 'Wolves of the Hunt', bandsWithOther: 'wolves' });
    const fight = o => {
      const s = at({ phase: PHASE.COMBAT_AFTER_BLOCKERS, p: [mine('craw_wurm')], o: o.map(c => ({ ...c, blocking: 'p-craw_wurm' })), fights: [['p-craw_wurm']] });
      return go({ ...s, blockers: Object.fromEntries(o.map(c => [c.iid, 'p-craw_wurm'])) }, { type: 'ADVANCE_PHASE' }, { type: 'ADVANCE_PHASE' });
    };
    expect(fight([wolf('a'), wolf('b')]).pendingChoice).toMatchObject({ controller: 'o' });
    expect(fight([wolf('a'), theirs('gray_ogre')]).pendingChoice).toMatchObject({ controller: 'p' });
  });
});

describe('@engine Scenario: cards that bend the game', () => {
  it('Camouflage shuffles who blocks whom', () => {
    const start = at({ phase: PHASE.COMBAT_AFTER_ATTACKERS, hand: ['camouflage'], fights: [['p-hill_giant'], ['p-craw_wurm'], ['p-bird_maiden']],
      p: [mine('hill_giant'), mine('craw_wurm'), mine('bird_maiden')], o: [theirs('grizzly_bears'), theirs('wall_of_stone')] });
    expect(castableNow(start.p.hand[0], start, 'p')).toBe(true);
    expect(castableNow(start.p.hand[0], start, 'o')).toBe(false);
    const s = advanceTo(casts(start, 'p-camouflage'), PHASE.COMBAT_BLOCKERS);
    const piles = go(s, { type: 'DECLARE_BLOCKER', blId: 'o-grizzly_bears', attId: 'p-hill_giant' }, { type: 'DECLARE_BLOCKER', blId: 'o-wall_of_stone', attId: 'p-hill_giant' });
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      const { blockers, turnState, o } = go(piles, { type: 'ADVANCE_PHASE' });
      expect(turnState.camouflaged).toBe(false);
      // One pile meets one attacker. Nobody on the ground reaches the bird.
      const met = [blockers['o-grizzly_bears'], blockers['o-wall_of_stone']];
      expect(met[0]).toBe(met[1]);
      expect(met[0]).not.toBe('p-bird_maiden');
      expect(o.bf.map(c => c.blocking ?? undefined)).toEqual(met);
      seen.add(met[0]);
    }
    expect([...seen].sort()).toEqual(['p-craw_wurm', 'p-hill_giant', undefined]);
  });

  it('Divine Intervention ends the duel in a draw on the second upkeep', () => {
    let s = casts(at({ hand: ['divine_intervention'] }), 'p-divine_intervention');
    expect(find(s, 'p-divine_intervention').counters.INTERVENTION).toBe(2);
    const upkeep = t => advanceTo(advanceTo(t, PHASE.END), PHASE.UPKEEP);
    s = upkeep(upkeep(s));
    expect([s.active, find(s, 'p-divine_intervention').counters.INTERVENTION, s.over]).toEqual(['p', 1, null]);
    s = upkeep(upkeep(s));
    expect(s.over).toEqual({ winner: null, reason: 'Divine Intervention' });
  });

  it('Chaos Orb destroys what it lands on, and then itself', () => {
    steady();
    const orb = o => use(at({ p: [mine('chaos_orb')], o }), 'p-chaos_orb', o[0].iid);
    expect(table(orb([theirs('hill_giant'), theirs('gray_ogre')]))).toEqual(['o-gray_ogre']);
    // It touches what can't be targeted, and what is protected from artifacts. It spares tokens.
    expect(table(orb([theirs('lurker')]))).toEqual([]);
    expect(table(orb([theirs('hill_giant', { isToken: true })]))).toEqual(['o-hill_giant']);
  });

  it('what is flipped can miss, or hit a neighbor in the same row, but nothing else', () => {
    const o = [theirs('forest'), theirs('gray_ogre'), theirs('hill_giant'), theirs('grizzly_bears'), theirs('craw_wurm')];
    const results = new Set();
    for (let i = 0; i < 300; i++) {
      const s = casts(at({ hand: ['falling_star'], o }), 'p-falling_star', 'o-hill_giant');
      const hit = o.filter(c => !find(s, c.iid) || find(s, c.iid).damage > 0).map(c => c.id);
      hit.forEach(id => results.add(id));
      if (!hit.length) results.add('nothing');
    }
    expect([...results].sort()).toEqual(['gray_ogre', 'grizzly_bears', 'hill_giant', 'nothing']);
  });

  it('Falling Star taps who survives it', () => {
    steady();
    const s = casts(at({ hand: ['falling_star'], o: [theirs('craw_wurm')] }), 'p-falling_star', 'o-craw_wurm');
    expect(find(s, 'o-craw_wurm')).toMatchObject({ damage: 3, tapped: true });
  });
});

describe('@engine Scenario: Illusionary Mask', () => {
  const hidden = (more = {}) => use(at({ p: [mine('illusionary_mask')], hand: ['craw_wurm'], ...more }), 'p-illusionary_mask', null, { handIid: 'p-craw_wurm' });

  it('hides a creature as a 2/2 until it fights, is hurt or taps', () => {
    const s = hidden();
    expect(find(s, 'p-craw_wurm')).toMatchObject({ name: 'Face-Down Creature', masked: true, summoningSick: true });
    expect(size(s, 'p-craw_wurm')).toEqual([2, 2]);
    // {4}{G}{G}
    expect(Object.values(s.p.mana).reduce((a, b) => a + b)).toBe(54 - 6);
    const hurt = casts(s, 'p-craw_wurm') && resolve(go({ ...s, p: { ...s.p, hand: [mine('lightning_bolt')] } }, { type: 'CAST_SPELL', who: 'p', iid: 'p-lightning_bolt', tgt: 'p-craw_wurm' }));
    expect(find(hurt, 'p-craw_wurm')).toMatchObject({ name: 'Craw Wurm', id: 'craw_wurm', damage: 3 });
    expect(find(hurt, 'p-craw_wurm').masked).toBeUndefined();
    expect(size(hurt, 'p-craw_wurm')).toEqual([6, 4]);
  });

  it('shows it as it attacks, and as it blocks', () => {
    const ready = { ...hidden(), phase: PHASE.COMBAT_ATTACKERS };
    ready.p = { ...ready.p, bf: ready.p.bf.map(c => ({ ...c, summoningSick: false })) };
    const s = go(ready, { type: 'DECLARE_ATTACKER', iid: 'p-craw_wurm' });
    expect(find(s, 'p-craw_wurm')).toMatchObject({ name: 'Craw Wurm', tapped: true, attacking: true });
    const down = hidden();
    let fight = { ...down, active: 'o', phase: PHASE.COMBAT_BLOCKERS, attackers: ['o-hill_giant'], o: { ...down.o, bf: [theirs('hill_giant', { attacking: true, tapped: true })] } };
    fight = go(fight, { type: 'DECLARE_BLOCKER', blId: 'p-craw_wurm', attId: 'o-hill_giant' });
    expect(find(fight, 'p-craw_wurm').masked).toBe(true);
    fight = advanceTo(fight, PHASE.COMBAT_END);
    expect([table(fight), find(fight, 'p-craw_wurm').name]).toEqual([['p-illusionary_mask', 'p-craw_wurm'], 'Craw Wurm']);
  });

  it('is its own card again wherever else it goes', () => {
    const unsummoned = resolve(cast({ ...hidden(), o: { ...hidden().o, hand: [theirs('unsummon')] } }, 'o-unsummon', 'p-craw_wurm', {}, 'o'));
    expect(unsummoned.p.hand[0]).toMatchObject({ id: 'craw_wurm', name: 'Craw Wurm' });
    const spell = go(at({ p: [mine('illusionary_mask')], hand: ['craw_wurm'], oHand: ['counterspell'] }), { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-illusionary_mask', handIid: 'p-craw_wurm' });
    const countered = casts(spell, 'o-counterspell', spell.stack[0].id, {}, 'o');
    expect(countered.p.gy[0]).toMatchObject({ id: 'craw_wurm', name: 'Craw Wurm' });
    // A copy of it is only what everybody can see.
    const clone = casts({ ...hidden(), o: { ...hidden().o, hand: [theirs('clone')] }, active: 'o' }, 'o-clone', 'p-craw_wurm', {}, 'o');
    expect(find(clone, 'o-clone')).toMatchObject({ name: 'Face-Down Creature' });
    expect(find(clone, 'o-clone').masked).toBeUndefined();
  });

  it('takes the colors that the card costs, and only at sorcery speed', () => {
    expect(table(hidden({ mana: 0, pMana: { ...POOR, R: 9 } }))).toEqual(['p-illusionary_mask']);
    expect(table(hidden({ phase: PHASE.UPKEEP }))).toEqual(['p-illusionary_mask']);
  });
});

describe('@engine Scenario: Shahrazad', () => {
  const start = () => casts(at({ hand: ['shahrazad', 'hill_giant'], p: [mine('forest')], pLife: 15, oLife: 8 }), 'p-shahrazad');
  /** They burn themselves out. */
  const lose = (s, who) => casts({ ...s, active: who, [who]: { ...s[who], life: 3, hand: [{ ...mine('lightning_bolt'), controller: who }], mana: { ...POOR, R: 1 } } }, 'p-lightning_bolt', who, {}, who);

  it('deals both players a new game from their libraries', () => {
    const s = start();
    expect(s.outerGame).toBeTruthy();
    expect([s.p.life, s.o.life, s.p.hand.length, s.p.lib.length, s.p.bf.length, s.turn, s.over]).toEqual([20, 20, 7, 13, 0, 1, null]);
    expect(s.p.hand.every(c => c.iid.startsWith('p-lib'))).toBe(true);
    expect(ids(s.outerGame.p.gy)).toEqual(['p-shahrazad']);
  });

  it('goes on as it was, and the loser pays with half their life, rounded up', () => {
    const back = lose(start(), 'p');
    expect(back.outerGame).toBeUndefined();
    expect([back.p.life, back.o.life, back.turn, back.over]).toEqual([7, 8, 9, null]);
    expect([ids(back.p.hand), ids(back.p.bf), back.p.lib.length]).toEqual([['p-hill_giant'], ['p-forest'], 20]);
    expect(lose(start(), 'o').o.life).toBe(4);
  });

  it('is a loss for both if it is a draw, or if nobody has enough cards for it', () => {
    const s = at({ hand: ['shahrazad'], pLife: 15, oLife: 1 });
    s.p.lib = s.p.lib.slice(0, 3);
    const short = casts(s, 'p-shahrazad');
    expect([short.p.life, short.o.life, short.over]).toEqual([7, 1, null]);
    const both = { ...s, o: { ...s.o, lib: [] } };
    expect(casts(both, 'p-shahrazad').over).toMatchObject({ winner: 'p' });
    expect(casts({ ...both, p: { ...both.p, life: 1 } }, 'p-shahrazad').over).toMatchObject({ winner: null });
  });
});

describe('@engine Scenario: Word of Command', () => {
  const command = (oHand, o, more = {}) => casts(at({ hand: ['word_of_command'], oHand, o, ...more, mana: 9 }), 'p-word_of_command');
  const lands = (id, n) => many(theirs(id), n);
  const drained = s => ({ ...s, o: { ...s.o, mana: POOR } });
  const obey = (s, optionId, more = {}) => resolve(go(drained(s), { type: 'RESOLVE_CHOICE', optionId, ...more }));

  it('has the opponent play a card with their own lands, at a target of your choice', () => {
    const asked = command(['lightning_bolt', 'hill_giant'], lands('mountain', 1));
    expect(asked.pendingChoice).toMatchObject({ kind: 'command', controller: 'p' });
    const s = obey(asked, 'o-lightning_bolt', { tgt: 'o' });
    expect([s.o.life, s.p.life, ids(s.o.gy), s.o.bf[0].tapped]).toEqual([17, 20, ['o-lightning_bolt'], true]);
  });

  it('does it whatever the type of the card, with the largest X there is', () => {
    const wrath = obey(command(['wrath_of_god'], [...lands('plains', 4), theirs('hill_giant')], { phase: PHASE.UPKEEP }), 'o-wrath_of_god');
    expect([wrath.o.bf.length, ids(wrath.o.gy).sort()]).toEqual([4, ['o-hill_giant', 'o-wrath_of_god']]);
    expect(obey(command(['fireball'], lands('mountain', 6)), 'o-fireball', { tgt: 'o' }).o.life).toBe(15);
  });

  it('leaves the card in hand if it can\'t be played', () => {
    for (const [card, bf] of [['hill_giant', lands('mountain', 2)], ['lightning_bolt', lands('forest', 3)], ['forest', []]]) {
      const s = obey(command([card], bf), `o-${card}`, { tgt: 'o' });
      expect([ids(s.o.hand), s.o.bf.some(c => c.tapped)]).toEqual([[`o-${card}`], false]);
    }
    expect(command([], []).pendingChoice).toBeNull();
    // Cards that nobody could play with these lands say so.
    expect(command(['hill_giant'], []).pendingChoice.options).toHaveLength(1);
  });
});

it('@engine every card of the last batch is in the database', () => {
  for (const id of ['adventurers_guildhouse', 'cathedral_of_serra', 'mountain_stronghold', 'seafarers_quay', 'unholy_citadel', 'master_of_the_hunt', 'shelkin_brownie',
    'camouflage', 'divine_intervention', 'chaos_orb', 'falling_star', 'illusionary_mask', 'shahrazad', 'word_of_command']) expect(getCardById(id)?.id).toBe(id);
});
