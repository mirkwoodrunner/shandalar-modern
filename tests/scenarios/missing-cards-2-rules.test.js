/**
 * @module-tag engine
 */
// The second batch of cards that the pool listed and the game didn't have: the ones that needed rules of their own.
import { describe, it, expect } from 'vitest';
import { castableNow, duelReducer, getPow, getTou, hasColor, hasKw } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { advanceTo, answer, at, casts, find, go, ids, mine, resolve, theirs, use } from './_table.js';

const size = (s, iid) => [getPow(find(s, iid), s), getTou(find(s, iid), s)];
/** The player attacks, and blocks are about to be final. */
const fight = (fights, table, more = {}) => at({ phase: PHASE.COMBAT_BLOCKERS, fights, ...table, ...more });
const NINE = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
const rich = s => ({ ...s, p: { ...s.p, mana: NINE }, o: { ...s.o, mana: NINE } });
/** Blocks are final, and what that sets off has resolved. Both players have mana again. */
const locked = s => resolve(rich(duelReducer(s, { type: 'ADVANCE_PHASE' })));
/** The table with this Aura on that creature, as if it had been cast. */
const enchant = (s, id, host, who = 'p') => ({
  ...casts({ ...s, active: who, [who]: { ...s[who], hand: [...s[who].hand, (who === 'p' ? mine : theirs)(id)] } }, `${who}-${id}`, host, {}, who), active: s.active,
});

describe('@engine Scenario: creatures of the second batch in combat', () => {
  it('Aisling Leprechaun paints whatever it fights, for good', () => {
    const s = locked(fight([['p-hill_giant', 'o-aisling_leprechaun']], { p: [mine('hill_giant')], o: [theirs('aisling_leprechaun')] }));
    expect(hasColor(find(s, 'p-hill_giant'), 'G')).toBe(true);
    expect(hasColor(find(s, 'p-hill_giant'), 'R')).toBe(false);
    expect(hasColor(find(advanceTo(s, PHASE.UPKEEP), 'p-hill_giant'), 'G')).toBe(true);
  });

  it('Arcades Sabboth guards untapped creatures that are not attacking', () => {
    const s = at({ p: [mine('arcades_sabboth'), mine('hill_giant'), mine('grizzly_bears', { tapped: true }), mine('gray_ogre', { attacking: true })] });
    expect([size(s, 'p-arcades_sabboth'), size(s, 'p-hill_giant'), size(s, 'p-grizzly_bears'), size(s, 'p-gray_ogre')]).toEqual([[7, 9], [3, 5], [2, 2], [2, 2]]);
    expect(size(use(s, 'p-arcades_sabboth'), 'p-arcades_sabboth')).toEqual([7, 10]);
  });

  it('Axelrod Gunnarson feeds on what dies after he has hurt it', () => {
    const hit = resolve(go(locked(fight([['p-axelrod_gunnarson', 'o-hill_giant']], { p: [mine('axelrod_gunnarson')], o: [theirs('hill_giant')] })), { type: 'ADVANCE_PHASE' }));
    const s = advanceTo(hit.pendingChoice ? resolve(go(hit, { type: 'RESOLVE_CHOICE', shares: hit.pendingChoice.options[0].shares })) : hit, PHASE.COMBAT_END);
    expect(ids(s.o.gy)).toContain('o-hill_giant');
    // 5 power against 3 toughness, with trample, and 1 more.
    expect([s.p.life, s.o.life]).toEqual([21, 17]);
  });

  it('Blazing Effigy goes out with a bang, a bigger one after another Effigy', () => {
    const s = at({ hand: ['lightning_bolt'], p: [mine('blazing_effigy')], o: [theirs('blazing_effigy'), theirs('mahamoti_djinn')] });
    const first = casts(s, 'p-lightning_bolt', 'p-blazing_effigy');
    expect(first.pendingChoice).toMatchObject({ kind: 'effigy', controller: 'p', amount: 3 });
    const second = answer(first, 'o-blazing_effigy');
    expect(second.pendingChoice).toMatchObject({ kind: 'effigy', controller: 'o', amount: 6 });
    expect(ids(answer(second, 'o-mahamoti_djinn').o.gy)).toContain('o-mahamoti_djinn');
  });

  it('Brine Hag shrinks whoever killed it', () => {
    const s = advanceTo(locked(fight([['p-mahamoti_djinn', 'o-brine_hag']], { p: [mine('mahamoti_djinn')], o: [theirs('brine_hag')] })), PHASE.MAIN_2);
    expect(ids(s.o.gy)).toContain('o-brine_hag');
    expect(ids(s.p.gy)).toEqual(['p-mahamoti_djinn']); // 2 damage on a 0/2
  });

  it('Clergy of the Holy Nimbus always regenerates, until an opponent pays', () => {
    const s = at({ hand: ['lightning_bolt', 'terror', 'unsummon'], o: [theirs('clergy_of_the_holy_nimbus')], p: [mine('clergy_of_the_holy_nimbus')] });
    expect(find(casts(s, 'p-lightning_bolt', 'o-clergy_of_the_holy_nimbus'), 'o-clergy_of_the_holy_nimbus')).toMatchObject({ tapped: true, damage: 0 });
    const paid = use(s, 'o-clergy_of_the_holy_nimbus');
    expect(ids(casts(paid, 'p-lightning_bolt', 'o-clergy_of_the_holy_nimbus').o.gy)).toContain('o-clergy_of_the_holy_nimbus');
    expect(find(use(s, 'p-clergy_of_the_holy_nimbus'), 'p-clergy_of_the_holy_nimbus').cantRegenerateThisTurn).toBeFalsy();
    expect(ids(casts(s, 'p-terror', 'o-clergy_of_the_holy_nimbus').o.gy)).toContain('o-clergy_of_the_holy_nimbus');
  });

  it('Floral Spuzzem eats an artifact instead of doing damage', () => {
    const s = locked(fight([['p-floral_spuzzem', null]], { p: [mine('floral_spuzzem')], o: [theirs('sol_ring')] }));
    expect(s.pendingChoice.kind).toBe('spuzzem');
    const ate = advanceTo(answer(s, 'o-sol_ring'), PHASE.MAIN_2);
    expect([ids(ate.o.gy), ate.o.life]).toEqual([['o-sol_ring'], 20]);
    const not = advanceTo(answer(s, 'NONE'), PHASE.MAIN_2);
    expect([ids(not.o.bf), not.o.life]).toEqual([['o-sol_ring'], 18]);
  });

  it('Giant Shark smells blood, and only then', () => {
    const table = { p: [mine('giant_shark')], o: [theirs('mahamoti_djinn'), theirs('island')], hand: ['lightning_bolt'] };
    const fresh = fight([['p-giant_shark', 'o-mahamoti_djinn']], table);
    expect(size(locked(fresh), 'p-giant_shark')).toEqual([4, 4]);
    const hurt = locked(casts(fresh, 'p-lightning_bolt', 'o-mahamoti_djinn'));
    expect(size(hurt, 'p-giant_shark')).toEqual([6, 4]);
    expect(hasKw(find(hurt, 'p-giant_shark'), 'TRAMPLE', hurt)).toBe(true);
  });

  it('Spitting Slug pays for first strike, or gives it to its foes', () => {
    const s = locked(fight([['p-spitting_slug', 'o-hill_giant']], { p: [mine('spitting_slug')], o: [theirs('hill_giant')] }));
    expect(s.pendingChoice).toMatchObject({ kind: 'spit', controller: 'p' });
    const quick = (t, iid) => hasKw(find(t, iid), 'FIRST_STRIKE', t);
    const [paid, not] = [answer(s, 'PAY'), answer(s, 'NO')];
    expect([quick(paid, 'p-spitting_slug'), quick(paid, 'o-hill_giant'), paid.p.mana.G]).toEqual([true, false, 8]);
    expect([quick(not, 'p-spitting_slug'), quick(not, 'o-hill_giant'), not.p.mana.G]).toEqual([false, true, 9]);
  });

  it('The Wretched takes its blockers, for as long as it stays', () => {
    const s = advanceTo(locked(fight([['p-the_wretched', 'o-hill_giant']], { p: [mine('the_wretched')], o: [theirs('hill_giant')], hand: ['terror', 'swords_to_plowshares'] })), PHASE.MAIN_2);
    expect(find(s, 'o-hill_giant').controller).toBe('p');
    expect(find(casts(rich(s), 'p-swords_to_plowshares', 'p-the_wretched'), 'o-hill_giant').controller).toBe('o');
  });

  it('Wall of Caltrops gets banding behind another Wall, not next to anyone else', () => {
    const block = other => {
      const s = fight([['p-hill_giant', 'o-wall_of_caltrops']], { p: [mine('hill_giant')], o: [theirs('wall_of_caltrops'), theirs(other)] });
      s.blockers[`o-${other}`] = 'p-hill_giant';
      s.o.bf[1].blocking = 'p-hill_giant';
      const t = locked(s);
      return hasKw(find(t, 'o-wall_of_caltrops'), 'BANDING', t);
    };
    expect([block('wall_of_stone'), block('hill_giant')]).toEqual([true, false]);
  });
});

describe('@engine Scenario: other permanents of the second batch', () => {
  it('Halfdane copies a size until his next upkeep', () => {
    const s = advanceTo(at({ active: 'o', phase: PHASE.END, p: [mine('halfdane')], o: [theirs('mahamoti_djinn'), theirs('grizzly_bears')] }), PHASE.UPKEEP);
    expect(ids(s.pendingChoice.options.map(o => ({ iid: o.id })))).toEqual(['o-mahamoti_djinn', 'o-grizzly_bears']);
    const big = answer(s, 'o-mahamoti_djinn');
    expect(size(big, 'p-halfdane')).toEqual([5, 6]);
    const next = advanceTo(advanceTo(big, PHASE.MAIN_1), PHASE.END);
    expect(size(next, 'p-halfdane')).toEqual([5, 6]);
  });

  it('Johan stays back, and the others attack without tapping', () => {
    const s = advanceTo(at({ p: [mine('johan'), mine('hill_giant')] }), PHASE.COMBAT_BEGIN);
    expect(s.pendingChoice.kind).toBe('johan');
    const back = go(answer(s, 'YES'), { type: 'ADVANCE_PHASE' });
    const sent = go(back, { type: 'DECLARE_ATTACKER', iid: 'p-hill_giant' }, { type: 'DECLARE_ATTACKER', iid: 'p-johan' });
    expect(sent.attackers).toEqual(['p-hill_giant']);
    expect(find(sent, 'p-hill_giant').tapped).toBe(false);
    expect(hasKw(find(advanceTo(sent, PHASE.MAIN_2), 'p-hill_giant'), 'VIGILANCE', advanceTo(sent, PHASE.MAIN_2))).toBe(false);
  });

  it('Lurker hides from spells, but not from abilities, and not once it has fought', () => {
    const s = at({ hand: ['lightning_bolt'], p: [mine('prodigal_sorcerer')], o: [theirs('lurker')] });
    expect(casts(s, 'p-lightning_bolt', 'o-lurker').p.hand).toHaveLength(1);
    expect(find(use(s, 'p-prodigal_sorcerer', 'o-lurker'), 'o-lurker').damage).toBe(1);
    const fought = locked(fight([['p-hill_giant', 'o-lurker']], { hand: ['lightning_bolt'], p: [mine('hill_giant')], o: [theirs('lurker')] }));
    expect(ids(casts(fought, 'p-lightning_bolt', 'o-lurker').o.gy)).toContain('o-lurker');
  });

  it('Stangg comes with his twin, and neither stays without the other', () => {
    const s = casts(at({ hand: ['stangg', 'swords_to_plowshares'] }), 'p-stangg');
    const twin = s.p.bf.find(c => c.tokenId === 'stangg_twin');
    expect(size(s, twin.iid)).toEqual([3, 4]);
    expect(casts(s, 'p-swords_to_plowshares', twin.iid).p.bf).toHaveLength(0);
    expect(casts(s, 'p-swords_to_plowshares', 'p-stangg').p.bf).toHaveLength(0);
    expect(ids(casts(s, 'p-swords_to_plowshares', twin.iid).p.gy)).toContain('p-stangg');
  });

  it('Runesword exiles what its bearer kills, and is lost with the bearer', () => {
    const table = { p: [mine('hill_giant'), mine('runesword')], o: [theirs('grizzly_bears')], hand: ['unsummon'] };
    const armed = use(locked(fight([['p-hill_giant', 'o-grizzly_bears']], table)), 'p-runesword', 'p-hill_giant');
    expect(size(armed, 'p-hill_giant')).toEqual([5, 3]);
    const after = advanceTo(armed, PHASE.MAIN_2);
    expect([ids(after.o.exile), ids(after.o.gy)]).toEqual([['o-grizzly_bears'], []]);
    expect(ids(casts(armed, 'p-unsummon', 'p-hill_giant').p.gy)).toContain('p-runesword');
  });
});

describe('@engine Scenario: Auras of the second batch', () => {
  it('Anti-Magic Aura sheds other Auras and stops spells', () => {
    const s = enchant(enchant(at({ p: [mine('hill_giant')], hand: ['unsummon', 'holy_strength'] }), 'weakness', 'p-hill_giant', 'o'), 'anti_magic_aura', 'p-hill_giant');
    expect(find(s, 'p-hill_giant').enchantments.map(e => e.name)).toEqual(['Anti-Magic Aura']);
    expect(ids(s.o.gy)).toEqual(['o-weakness']);
    expect(casts(s, 'p-unsummon', 'p-hill_giant').p.hand).toHaveLength(2);
    expect(casts(s, 'p-holy_strength', 'p-hill_giant').p.hand).toHaveLength(2);
  });

  it('Spectral Cloak hides an untapped creature from everything', () => {
    const s = enchant(at({ p: [mine('hill_giant')], o: [theirs('prodigal_sorcerer')], hand: ['unsummon'] }), 'spectral_cloak', 'p-hill_giant');
    expect(casts(s, 'p-unsummon', 'p-hill_giant').p.hand).toHaveLength(1);
    expect(find(use(s, 'o-prodigal_sorcerer', 'p-hill_giant', {}, 'o'), 'p-hill_giant').damage).toBe(0);
    const tapped = { ...s, p: { ...s.p, bf: s.p.bf.map(c => ({ ...c, tapped: true })) } };
    expect(ids(casts(tapped, 'p-unsummon', 'p-hill_giant').p.hand)).toContain('p-hill_giant');
  });

  it('Infinite Authority destroys small foes, and the host grows', () => {
    const start = enchant(at({ p: [mine('grizzly_bears')], o: [theirs('hill_giant')] }), 'infinite_authority', 'p-grizzly_bears');
    const s = { ...start, phase: PHASE.COMBAT_BLOCKERS, attackers: ['p-grizzly_bears'], blockers: { 'o-hill_giant': 'p-grizzly_bears' }, fogActive: true };
    s.p.bf[0].attacking = true;
    s.o.bf[0].blocking = 'p-grizzly_bears';
    const after = advanceTo(locked(s), PHASE.END);
    expect(ids(after.o.gy)).toContain('o-hill_giant');
    expect(find(after, 'p-grizzly_bears').counters.P1P1).toBe(1);
  });

  it('Tangle Kelp taps, and holds only who has attacked', () => {
    const s = enchant(at({ active: 'o', o: [theirs('hill_giant'), theirs('gray_ogre')], hand: [] }), 'tangle_kelp', 'o-hill_giant');
    expect(find(s, 'o-hill_giant').tapped).toBe(true);
    const round = attacked => {
      const t = { ...s, turnState: { ...s.turnState, attackedThisCombat: attacked } };
      return find(advanceTo(advanceTo(advanceTo(t, PHASE.END), PHASE.MAIN_1), PHASE.END) && advanceTo(advanceTo(advanceTo(advanceTo(t, PHASE.END), PHASE.MAIN_1), PHASE.END), PHASE.MAIN_1), 'o-hill_giant').tapped;
    };
    expect([round([]), round(['o-hill_giant'])]).toEqual([false, true]);
  });

  it('Puppet Master saves the creature, and itself for UUU', () => {
    const s = enchant(at({ p: [mine('hill_giant')], hand: ['lightning_bolt'] }), 'puppet_master', 'p-hill_giant');
    const died = casts(s, 'p-lightning_bolt', 'p-hill_giant');
    expect(ids(died.p.hand)).toEqual(['p-hill_giant']);
    expect(died.pendingChoice.kind).toBe('puppet');
    expect(ids(answer(died, 'PAY').p.hand)).toEqual(['p-hill_giant', 'p-puppet_master']);
    expect(ids(answer(died, 'NO').p.gy)).toContain('p-puppet_master');
  });

  it('Dream Coat paints its host in any colors, once each turn', () => {
    const s = enchant(at({ p: [mine('hill_giant')] }), 'dream_coat', 'p-hill_giant');
    const done = answer(answer(answer(use(s, 'p-dream_coat'), 'W'), 'B'), 'DONE');
    expect(['W', 'U', 'B', 'R', 'G'].filter(c => hasColor(find(done, 'p-hill_giant'), c))).toEqual(['W', 'B']);
    expect(use(done, 'p-dream_coat').pendingChoice).toBeFalsy();
  });
});

describe('@engine Scenario: the Glyphs of the second batch', () => {
  const table = { p: [mine('hill_giant')], o: [theirs('wall_of_stone')], hand: [] };
  const walled = (more = {}) => locked(fight([['p-hill_giant', 'o-wall_of_stone']], { ...table, ...more }));

  it('Glyph of Delusion keeps the attacker tapped for as many turns as it has power', () => {
    const s = casts(walled({ oHand: ['glyph_of_delusion'] }), 'o-glyph_of_delusion', 'p-hill_giant', {}, 'o');
    expect(find(s, 'p-hill_giant').counters.GLYPH).toBe(3);
    const later = advanceTo(advanceTo(advanceTo(s, PHASE.END), PHASE.END), PHASE.MAIN_1);
    expect(find(later, 'p-hill_giant')).toMatchObject({ tapped: true, counters: { GLYPH: 2 } });
  });

  it('Glyph of Doom destroys what the Wall blocked', () => {
    const s = casts(walled({ oHand: ['glyph_of_doom'] }), 'o-glyph_of_doom', 'o-wall_of_stone', {}, 'o');
    expect(ids(s.p.bf)).toEqual(['p-hill_giant']);
    expect(ids(advanceTo(s, PHASE.MAIN_2).p.gy)).toContain('p-hill_giant');
  });

  it("Glyph of Life turns the attacker's damage into life", () => {
    const s = casts(walled({ oHand: ['glyph_of_life'] }), 'o-glyph_of_life', 'o-wall_of_stone', {}, 'o');
    expect(advanceTo(s, PHASE.MAIN_2).o.life).toBe(23);
  });

  it('Glyph of Reincarnation comes after combat, and trades one creature for another', () => {
    const s = walled({ oHand: ['glyph_of_reincarnation'], pGy: [mine('grizzly_bears')] });
    expect(castableNow(getCardById('glyph_of_reincarnation'), s, 'o')).toBe(false);
    const asked = casts(rich(advanceTo(s, PHASE.MAIN_2)), 'o-glyph_of_reincarnation', 'o-wall_of_stone', {}, 'o');
    expect(asked.pendingChoice).toMatchObject({ kind: 'reincarnate', controller: 'o' });
    expect(ids(answer(asked, 'p-grizzly_bears').p.bf)).toEqual(['p-grizzly_bears']);
  });
});
