/**
 * @module-tag engine
 */
// How the AI uses the cards of the original 1997 enemy decks. The rules are in aiCards.js, one
// per kind of card. Each case is a position where the card is good, or where it would be wasted.
import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { chooseOption, spellTargets } from '../../src/engine/aiCards.js';
import { ARCHETYPES, getCardById } from '../../src/data/cards.js';
import { HENCHMAN_TABLE } from '../../src/engine/MapGenerator.js';
import { ROSTER } from '../../src/data/roster.js';
import { unsupportedCards } from '../../src/session/cardSupport.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const BASICS = { W: 'plains', U: 'island', B: 'swamp', R: 'mountain', G: 'forest' };
const put = who => (id, over = {}) => ({
  ...getCardById(id), iid: over.iid ?? `${who}-${id}`, controller: who, tapped: false, summoningSick: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [], attacking: false, blocking: null, ...over,
});
const mine = put('o');
const yours = put('p');
const lands = (colors, who = 'o') => [...colors].map((c, i) => put(who)(BASICS[c], { iid: `${who}-land${i}` }));

/** A position on the AI's first main phase, unless `over` says otherwise. */
function at({ hand = [], o = [], p = [], mana = '', theirs = '', oLife = 20, pLife = 20, pHand = 3, fights = null, ...over }) {
  const s = makeState({
    active: 'o', phase: PHASE.MAIN_1, turn: 9, landsPlayed: 1,
    oHand: hand.map(id => mine(id)), oBf: [...lands(mana), ...o], pBf: [...lands(theirs, 'p'), ...p],
    pHand: Array.from({ length: pHand }, (_, i) => yours('forest', { iid: `card${i}` })), ...over,
  });
  s.oppArch = { id: 'GENERIC' };
  s.o.life = oLife;
  s.p.life = pLife;
  s.o.lib = Array.from({ length: 30 }, (_, i) => mine('forest', { iid: `lib${i}` }));
  if (s.active === 'p') s.priorityWindow = true;
  if (fights) {
    for (const [attacker, blocker] of fights) {
      const [a, b] = s.active === 'o' ? [s.o, s.p] : [s.p, s.o];
      Object.assign(a.bf.find(c => c.iid === attacker), { attacking: true, tapped: true });
      s.attackers.push(attacker);
      if (blocker) {
        b.bf.find(c => c.iid === blocker).blocking = attacker;
        s.blockers[blocker] = attacker;
      }
    }
  }
  return s;
}
const uses = s => aiDecide(s).filter(a => ['CAST_SPELL', 'ACTIVATE_ABILITY'].includes(a.type));
const first = s => uses(s)[0];
const using = id => ({ iid: `o-${id}` });
/** The state after everything that the AI planned, with its spells and abilities resolved. */
const played = s => {
  let t = s;
  for (const a of aiDecide(s)) if (a.type !== 'PASS_PRIORITY') t = duelReducer(t, a);
  while (t.stack.length) t = duelReducer(t, { type: 'RESOLVE_STACK' });
  return t;
};
const onBoard = (s, iid) => [...s.o.bf, ...s.p.bf].find(c => c.iid === iid);
const inFight = { phase: PHASE.COMBAT_AFTER_BLOCKERS };

describe('@engine AI card knowledge: Auras', () => {
  it.each([
    ['paralyze', 'B'], ['weakness', 'B'], ['creature_bond', 'UU'], ['backfire', 'U'], ['spirit_shackle', 'BB'], ['wanderlust', 'GGG'],
  ])('%s goes on the player\'s creature, never on its own', (id, mana) => {
    const s = at({ hand: [id], mana, o: [mine('craw_wurm')], p: [yours('hill_giant')] });
    expect(first(s)).toMatchObject({ ...using(id), tgt: 'p-hill_giant' });
    expect(first(at({ hand: [id], mana, o: [mine('craw_wurm')] }))).toBeUndefined();
  });

  it.each([
    ['unstable_mutation', 'U'], ['regeneration', 'GG'], ['firebreathing', 'R'], ['blessing', 'WW'], ['eternal_warrior', 'R'], ['web', 'G'],
    ['instill_energy', 'G'], ['aspect_of_wolf', 'GGGG'], ['fear', 'BB'],
  ])('%s goes on its own creature, never on the player\'s', (id, mana) => {
    const s = at({ hand: [id], mana, o: [mine('hill_giant')], p: [yours('wall_of_stone', { tapped: id === 'unstable_mutation' })] });
    expect(first(s)).toMatchObject({ ...using(id), tgt: 'o-hill_giant' });
    expect(first(at({ hand: [id], mana, p: [yours('hill_giant')] }))).toBeUndefined();
  });

  it('Immolation kills a creature that it can kill, and leaves a tougher one alone', () => {
    expect(first(at({ hand: ['immolation'], mana: 'R', p: [yours('grizzly_bears'), yours('craw_wurm')] })).tgt).toBe('p-grizzly_bears');
    expect(first(at({ hand: ['immolation'], mana: 'R', p: [yours('hill_giant')] }))).toBeUndefined();
  });

  it('Unstable Mutation waits until the creature can attack', () => {
    expect(first(at({ hand: ['unstable_mutation'], mana: 'U', o: [mine('phantom_monster', { summoningSick: true })] }))).toBeUndefined();
    expect(first(at({ hand: ['unstable_mutation'], mana: 'U', o: [mine('phantom_monster')], phase: PHASE.MAIN_2 }))).toBeUndefined();
  });

  it('Spirit Link takes the sting out of the player\'s big creature', () => {
    expect(first(at({ hand: ['spirit_link'], mana: 'W', o: [mine('savannah_lions')], p: [yours('craw_wurm')] })).tgt).toBe('p-craw_wurm');
  });

  it('Fear is for getting past blockers, and does nothing against black ones', () => {
    expect(first(at({ hand: ['fear'], mana: 'BB', o: [mine('hill_giant')], p: [yours('hill_giant')] })).tgt).toBe('o-hill_giant');
    expect(first(at({ hand: ['fear'], mana: 'BB', o: [mine('grizzly_bears')], p: [yours('black_knight')] }))).toBeUndefined();
  });

  it('Red Ward needs something red to be safe from', () => {
    const s = p => at({ hand: ['red_ward'], mana: 'W', o: [mine('serra_angel')], p });
    expect(first(s([yours('hill_giant')])).tgt).toBe('o-serra_angel');
    expect(first(s([yours('grizzly_bears')]))).toBeUndefined();
  });

  it('Animate Wall only goes on a Wall that can hit', () => {
    expect(first(at({ hand: ['animate_wall'], mana: 'W', o: [mine('wall_of_swords'), mine('hill_giant')] })).tgt).toBe('o-wall_of_swords');
    expect(first(at({ hand: ['animate_wall'], mana: 'W', o: [mine('wall_of_stone')] }))).toBeUndefined();
  });

  it('never puts the same Aura on a creature twice', () => {
    const giant = yours('hill_giant', { enchantments: [{ iid: 'old', name: 'Paralyze', mod: { paralyzed: true }, controller: 'o' }] });
    expect(first(at({ hand: ['paralyze'], mana: 'B', p: [giant] }))).toBeUndefined();
  });

  it.each([['blight', 'BB'], ['psychic_venom', 'UU'], ['cursed_land', 'BBBB'], ['phantasmal_terrain', 'UU'], ['evil_presence', 'B']])('%s spoils a land of the player', (id, mana) => {
    expect(first(at({ hand: [id], mana, theirs: 'W' }))).toMatchObject({ ...using(id), tgt: 'p-land0' });
    expect(first(at({ hand: [id], mana }))).toBeUndefined();
  });

  it('Phantasmal Terrain makes it a type that the player can\'t use', () => {
    const s = at({ theirs: 'WWU' });
    const options = Object.values(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']).map(id => ({ id, label: id }));
    expect(['Swamp', 'Mountain', 'Forest']).toContain(chooseOption({ kind: 'basicLandTypeChoice', targetIid: 'p-land0', options }, s));
  });

  it.each([['clone', ['p-serra_angel']], ['vesuvan_doppelganger', ['p-serra_angel']], ['dance_of_many', null]])('%s: protection from blue only stops what targets', (id, copied) => {
    const angel = yours('serra_angel', { enchantments: [{ iid: 'ward', name: 'Blue Ward', mod: { protection: ['U'] }, controller: 'p' }] });
    expect(spellTargets(mine(id), at({ p: [angel] }))).toEqual(copied);
    expect(spellTargets(mine(id), at({ p: [yours('serra_angel')] }))).toEqual(['p-serra_angel']);
  });

  it('Dance of Many: copies the best creature, pays for it, and is cast once', () => {
    const position = { hand: ['dance_of_many'], mana: 'UU' };
    const angel = yours('serra_angel');
    expect(first(at({ ...position, p: [yours('hill_giant'), angel] }))).toMatchObject({ ...using('dance_of_many'), tgt: 'p-serra_angel' });
    expect(first(at({ ...position, p: [yours('grizzly_bears')] }))).toBeUndefined();
    expect(first(at({ ...position, p: [{ ...angel, isToken: true }] }))).toBeUndefined();
    expect(first(at({ ...position, o: [mine('dance_of_many', { iid: 'first' })], p: [angel] }))).toBeUndefined();
    let s = played(at({ ...position, p: [angel] }));
    expect(s.o.bf.filter(c => c.isToken).map(c => c.name)).toEqual(['Serra Angel']);
    s = duelReducer({ ...s, phase: PHASE.UNTAP, active: 'o', o: { ...s.o, bf: s.o.bf.map(c => ({ ...c, tapped: false })) } }, { type: 'ADVANCE_PHASE' });
    while (s.stack.length) s = duelReducer(s, { type: 'RESOLVE_STACK' });
    expect(s.o.bf.map(c => c.id)).toContain('dance_of_many');
  });

  it('Oubliette: takes the player\'s best creature, not a small one', () => {
    const position = { hand: ['oubliette'], mana: 'BBB' };
    expect(first(at({ ...position, p: [yours('grizzly_bears'), yours('serra_angel')] }))).toMatchObject({ ...using('oubliette'), tgt: 'p-serra_angel' });
    expect(first(at({ ...position, p: [yours('llanowar_elves')] }))).toBeUndefined();
    expect(played(at({ ...position, p: [yours('serra_angel')] })).p.bf.map(c => c.id)).not.toContain('serra_angel');
  });

  it('Wild Growth goes on its own land, and its mana counts from then on', () => {
    expect(first(at({ hand: ['wild_growth'], mana: 'G' }))).toMatchObject({ ...using('wild_growth'), tgt: 'o-land0' });
    const grown = lands('GG');
    grown[0].enchantments = [{ iid: 'growth', name: 'Wild Growth', mod: { wildGrowth: true }, controller: 'o' }];
    expect(first(at({ hand: ['ironroot_treefolk'], o: grown }))).toBeUndefined();
    expect(first(at({ hand: ['ley_druid'], o: grown }))).toMatchObject(using('ley_druid'));
  });

  it('Steal Artifact and Copy Artifact take the best one', () => {
    const p = [yours('mox_ruby'), yours('juggernaut')];
    expect(first(at({ hand: ['steal_artifact'], mana: 'UUUU', p })).tgt).toBe('p-juggernaut');
    expect(first(at({ hand: ['copy_artifact'], mana: 'UU', p })).tgt).toBe('p-juggernaut');
    expect(first(at({ hand: ['copy_artifact'], mana: 'UU' }))).toBeUndefined();
  });

  it('Feedback, Power Leak and Warp Artifact find something to sit on', () => {
    expect(first(at({ hand: ['feedback'], mana: 'UUU', p: [yours('crusade')] })).tgt).toBe('p-crusade');
    expect(first(at({ hand: ['power_leak'], mana: 'UU', p: [yours('crusade')] })).tgt).toBe('p-crusade');
    expect(first(at({ hand: ['warp_artifact'], mana: 'BB', p: [yours('juggernaut')] })).tgt).toBe('p-juggernaut');
    expect(first(at({ hand: ['warp_artifact'], mana: 'BB', o: [mine('juggernaut')] }))).toBeUndefined();
  });
});

describe('@engine AI card knowledge: cards that count for both sides', () => {
  const bears = who => [who('grizzly_bears'), who('grizzly_bears', { iid: `${who === mine ? 'o' : 'p'}-second` })];

  it.each([
    ['meekstone', 'U', { p: [yours('craw_wurm')] }, { o: [mine('craw_wurm')] }],
    ['smoke', 'RR', { p: bears(yours) }, { o: bears(mine) }],
    ['karma', 'WWWW', { theirs: 'BB' }, { theirs: 'WW' }],
    ['lifetap', 'UU', { theirs: 'G' }, { theirs: 'W' }],
    ['gloom', 'BBB', { theirs: 'W' }, { theirs: 'R' }],
    ['conversion', 'WWWW', { theirs: 'RR' }, { theirs: 'GG' }],
    ['energy_flux', 'UUU', { p: [yours('juggernaut')] }, { o: [mine('juggernaut')] }],
    ['manabarbs', 'RRRR', { oLife: 15, pLife: 10 }, { oLife: 5, pLife: 15 }],
    ['power_surge', 'RR', { oLife: 15, pLife: 10 }, { oLife: 5, pLife: 15 }],
    ['armageddon_clock', 'RRRRRR', { oLife: 15, pLife: 10 }, { oLife: 5, pLife: 15 }],
    ['castle', 'WWWW', { o: bears(mine) }, { p: bears(yours) }],
    ['orcish_oriflamme', 'RRRR', { o: bears(mine) }, { p: bears(yours) }],
    ['fortified_area', 'WWW', { o: [mine('wall_of_swords')] }, { o: bears(mine) }],
    ['living_lands', 'GGGG', {}, { p: [...bears(yours), yours('craw_wurm')], theirs: 'GG' }],
    ['kormus_bell', 'BBBB', {}, { p: [...bears(yours), yours('craw_wurm')], theirs: 'BB' }],
    ['circle_of_protection_red', 'WW', { theirs: 'R' }, { theirs: 'G' }],
    ['circle_of_protection_artifacts', 'WW', { p: [yours('juggernaut')] }, { theirs: 'G' }],
    ['black_vise', 'U', { pHand: 6 }, { pHand: 1 }],
    ['greed', 'BBBB', { oLife: 20 }, { oLife: 4 }],
    ['armageddon', 'WWWW', { o: [mine('serra_angel')], theirs: 'WWWW' }, { p: [yours('serra_angel')], theirs: 'WWWW' }],
    ['inferno', 'RRRRRRR', { p: bears(yours) }, { o: bears(mine), p: [] }],
    ['balance', 'WW', { p: bears(yours) }, { o: bears(mine), pHand: 0 }],
    ['stasis', 'UUUUUU', { o: [mine('craw_wurm')] }, { p: [yours('craw_wurm')] }],
  ])('%s when it hurts the player more', (id, mana, good, bad) => {
    expect(first(at({ hand: [id], mana, ...good }))).toMatchObject(using(id));
    expect(first(at({ hand: [id], mana, ...bad }))).toBeUndefined();
  });

  it.each(['the_hive', 'aladdinss_ring', 'ivory_tower', 'kismet', 'land_tax', 'soul_net', 'necropolis_of_azar', 'celestial_prism', 'white_mana_battery', 'conservator', 'howling_mine', 'dingus_egg', 'iron_star', 'library_of_leng'])(
    '%s at any time', id => expect(first(at({ hand: [id], mana: 'WWWWBBBB', pHand: 4 }))).toMatchObject(using(id)));

  it('no second copy of a card that adds nothing', () => {
    expect(first(at({ hand: ['kismet'], mana: 'WWWW', o: [mine('kismet', { iid: 'there' })] }))).toBeUndefined();
    expect(first(at({ hand: ['the_hive'], mana: 'WWWWW', o: [mine('the_hive', { iid: 'there', tapped: true })] }))).toMatchObject(using('the_hive'));
  });

  it('Earthquake and Hurricane with the X that kills most, and never enough to kill itself', () => {
    const quake = at({ hand: ['earthquake'], mana: 'RRRRRRRR', o: [mine('phantom_monster')], p: [yours('grizzly_bears'), yours('pearled_unicorn')] });
    expect(first(quake)).toMatchObject({ ...using('earthquake'), xVal: 2 });
    expect(first(at({ hand: ['hurricane'], mana: 'GGGGG', p: [yours('grizzly_bears')] }))).toBeUndefined();
    expect(first(at({ hand: ['hurricane'], mana: 'GGGGG', p: [yours('phantom_monster')] })).xVal).toBe(3);
    expect(first(at({ hand: ['earthquake'], mana: 'RRRRR', oLife: 4, pLife: 4 }))).toBeUndefined();
    expect(first(at({ hand: ['earthquake'], mana: 'RRRRR', oLife: 9, pLife: 4 })).xVal).toBe(4);
  });

  it('Mana Flare doubles what its lands can pay for', () => {
    expect(first(at({ hand: ['craw_wurm'], mana: 'GGG', o: [mine('mana_flare')] }))).toMatchObject(using('craw_wurm'));
    expect(onBoard(played(at({ hand: ['craw_wurm'], mana: 'GGG', o: [mine('mana_flare')] })), 'o-craw_wurm')).toBeDefined();
    expect(first(at({ hand: ['craw_wurm'], mana: 'GGG' }))).toBeUndefined();
  });
});

describe('@engine AI card knowledge: spells wait for their moment', () => {
  it.each([
    ['twiddle', 'U'], ['jump', 'U'], ['howl_from_beyond', 'BBBB'], ['blood_lust', 'RR'], ['magical_hack', 'U'], ['sleight_of_mind', 'U'], ['lifelace', 'G'], ['sandstorm', 'G'],
    ['reverse_damage', 'WWW'], ['eye_for_an_eye', 'WW'], ['morale', 'WWW'], ['marsh_gas', 'B'], ['fog', 'G'], ['sirenss_call', 'U'], ['detonate', 'RRRR'], ['crumble', 'G'],
    ['energy_tap', 'U'], ['drain_power', 'UU'], ['guardian_angel', 'WWW'], ['mana_short', 'UUU'], ['simulacrum', 'BB'], ['winds_of_change', 'R'], ['hurkyls_recall', 'UU'],
    ['winter_blast', 'GGG'], ['ashes_to_ashes', 'BBB'], ['channel', 'GG'], ['clone', 'UUUU'],
  ])('%s is not cast on an empty table', (id, mana) => {
    for (const phase of [PHASE.UPKEEP, PHASE.MAIN_1, PHASE.MAIN_2]) expect(first(at({ hand: [id], mana, phase }))).toBeUndefined();
  });

  it('Blood Lust and Howl from Beyond finish an unblocked attack', () => {
    const attack = { ...inFight, o: [mine('grizzly_bears')], pLife: 6, fights: [['o-grizzly_bears']] };
    expect(first(at({ hand: ['blood_lust'], mana: 'RR', ...attack }))).toMatchObject({ ...using('blood_lust'), tgt: 'o-grizzly_bears' });
    expect(first(at({ hand: ['howl_from_beyond'], mana: 'BBBBB', ...attack }))).toMatchObject({ ...using('howl_from_beyond'), tgt: 'o-grizzly_bears', xVal: 4 });
    expect(played(at({ hand: ['howl_from_beyond'], mana: 'BBBBB', ...attack })).o.bf.at(-1).eotBuffs).toContainEqual(expect.objectContaining({ power: 4 }));
  });

  it('Jump sends its creature over the blockers', () => {
    const s = p => at({ hand: ['jump'], mana: 'U', o: [mine('craw_wurm')], p });
    expect(first(s([yours('hill_giant')]))).toMatchObject({ ...using('jump'), tgt: 'o-craw_wurm' });
    expect(first(s([yours('serra_angel')]))).toBeUndefined();
  });

  it('Twiddle taps a blocker before an attack, or the attacker in the player\'s upkeep', () => {
    expect(first(at({ hand: ['twiddle'], mana: 'U', o: [mine('hill_giant')], p: [yours('serra_angel')] })).tgt).toBe('p-serra_angel');
    expect(first(at({ hand: ['twiddle'], mana: 'U', active: 'p', phase: PHASE.UPKEEP, p: [yours('serra_angel')] })).tgt).toBe('p-serra_angel');
  });

  it('Reverse Damage and Eye for an Eye wait for a big hit, and shield against the attacker', () => {
    const hit = id => at({ hand: [id], mana: 'WWW', active: 'p', ...inFight, p: [yours('crusade'), yours('craw_wurm')], fights: [['p-craw_wurm']] });
    for (const id of ['reverse_damage', 'eye_for_an_eye']) {
      expect(first(hit(id))).toMatchObject(using(id));
      expect(played(hit(id)).turnState.damageShields.o[0].chosenSourceIid).toBe('p-craw_wurm');
    }
    expect(first(at({ hand: ['reverse_damage'], mana: 'WWW', active: 'p', ...inFight, p: [yours('grizzly_bears')], fights: [['p-grizzly_bears']] }))).toBeUndefined();
  });

  it('Detonate pays exactly for the artifact, Crumble and Hurkyl\'s Recall find theirs', () => {
    expect(first(at({ hand: ['detonate'], mana: 'RRRRRRR', p: [yours('juggernaut')] }))).toMatchObject({ tgt: 'p-juggernaut', xVal: 4 });
    expect(played(at({ hand: ['detonate'], mana: 'RRRRRRR', p: [yours('juggernaut')] })).p.life).toBe(16);
    expect(first(at({ hand: ['crumble'], mana: 'G', p: [yours('juggernaut')] })).tgt).toBe('p-juggernaut');
    expect(first(at({ hand: ['hurkyls_recall'], mana: 'UU', p: [yours('juggernaut')] })).tgt).toBe('p');
  });

  it('Magical Hack turns a landwalk toward the land that the player has', () => {
    const s = at({ hand: ['magical_hack'], mana: 'U', theirs: 'R', o: [mine('bog_wraith')], p: [yours('hill_giant')] });
    expect(first(s)).toMatchObject({ tgt: 'o-bog_wraith', fromKw: 'SWAMPWALK', toKw: 'MOUNTAINWALK' });
    expect(onBoard(played(s), 'o-bog_wraith').keywords).toContain('MOUNTAINWALK');
  });

  it('Sleight of Mind points a Circle at the color that the player has', () => {
    const s = at({ hand: ['sleight_of_mind'], mana: 'U', theirs: 'GG', o: [mine('circle_of_protection_red')] });
    expect(first(s)).toMatchObject({ tgt: 'o-circle_of_protection_red', fromColor: 'R', toColor: 'G' });
  });

  it('Ashes to Ashes takes the two best creatures', () => {
    const s = at({ hand: ['ashes_to_ashes'], mana: 'BBB', p: [yours('grizzly_bears'), yours('serra_angel'), yours('craw_wurm')] });
    expect([first(s).tgt, first(s).tgt2].sort()).toEqual(['p-craw_wurm', 'p-serra_angel']);
    expect(played(s).p.exile).toHaveLength(2);
  });

  it('Mana Short comes in the player\'s upkeep, Siren\'s Call when it kills', () => {
    const upkeep = { active: 'p', phase: PHASE.UPKEEP };
    expect(first(at({ hand: ['mana_short'], mana: 'UUU', theirs: 'WWWW', ...upkeep })).tgt).toBe('p');
    expect(first(at({ hand: ['sirenss_call'], mana: 'U', o: [mine('wall_of_swords')], p: [yours('grizzly_bears')], ...upkeep }))).toMatchObject(using('sirenss_call'));
    expect(first(at({ hand: ['sirenss_call'], mana: 'U', o: [mine('grizzly_bears')], p: [yours('craw_wurm')], ...upkeep }))).toBeUndefined();
  });

  it('Winds of Change trades in a hand of lands', () => {
    expect(first(at({ hand: ['winds_of_change', 'plains', 'island', 'swamp', 'forest'], mana: 'RRRRR' }))).toMatchObject(using('winds_of_change'));
  });

  it('Winter Blast clears the way for a real attack', () => {
    const s = o => at({ hand: ['winter_blast'], mana: 'GGG', o, p: [yours('hill_giant')] });
    expect(first(s([mine('craw_wurm')]))).toMatchObject({ ...using('winter_blast'), xVal: 1 });
    expect(first(s([]))).toBeUndefined();
  });

  it('Clone and Vesuvan Doppelganger copy the best creature', () => {
    for (const id of ['clone', 'vesuvan_doppelganger']) {
      expect(first(at({ hand: [id], mana: 'UUUUU', o: [mine('grizzly_bears')], p: [yours('serra_angel')] })).tgt).toBe('p-serra_angel');
    }
  });
});

describe('@engine AI card knowledge: abilities', () => {
  const end = { active: 'p', phase: PHASE.END };

  it('mana that is left over works at the end of the player\'s turn', () => {
    expect(played(at({ mana: 'WWWWW', o: [mine('the_hive')], ...end })).o.bf.some(c => c.name === 'Wasp')).toBe(true);
    expect(first(at({ mana: 'WWWWWWWW', o: [mine('aladdinss_ring')], ...end })).tgt).toBe('p');
    expect(first(at({ mana: 'B', o: [mine('greed')], ...end }))).toMatchObject(using('greed'));
    expect(first(at({ mana: 'B', o: [mine('greed')], oLife: 6, ...end }))).toBeUndefined();
    expect(first(at({ mana: 'WW', o: [mine('white_mana_battery')], ...end }))).toMatchObject({ abilityId: 'battery_charge' });
    expect(first(at({ o: [mine('sindbad')], ...end }))).toMatchObject(using('sindbad'));
  });

  it('Aladdin\'s Ring kills what it can in the main phase', () => {
    expect(first(at({ mana: 'WWWWWWWW', o: [mine('aladdinss_ring')], p: [yours('serra_angel')] })).tgt).toBe('p-serra_angel');
  });

  it('Apprentice Wizard and a mana battery pay for a card that is out of reach', () => {
    const wizard = at({ hand: ['juggernaut'], mana: 'UU', o: [mine('apprentice_wizard')] });
    expect(uses(wizard).map(a => a.iid)).toEqual(['o-apprentice_wizard', 'o-juggernaut']);
    const serra = at({ hand: ['serra_angel'], mana: 'WWW', o: [mine('white_mana_battery', { counters: { CHARGE: 2 } })] });
    expect(uses(serra).map(a => a.iid)).toEqual(['o-white_mana_battery', 'o-serra_angel']);
    expect(onBoard(played(serra), 'o-serra_angel')).toBeDefined();
    expect(first(at({ mana: 'UU', o: [mine('apprentice_wizard')] }))).toBeUndefined();
  });

  it('Drain Power, if the player\'s lands pay for something big', () => {
    expect(first(at({ hand: ['drain_power', 'mahamoti_djinn'], mana: 'UUUU', theirs: 'WWWW' }))).toMatchObject(using('drain_power'));
  });

  it('Northern Paladin destroys something black, Aswan Jaguar the type it hunts', () => {
    expect(first(at({ mana: 'WW', o: [mine('northern_paladin')], p: [yours('hill_giant'), yours('hypnotic_specter')] })).tgt).toBe('p-hypnotic_specter');
    // Black Knight has protection from white.
    expect(first(at({ mana: 'WW', o: [mine('northern_paladin')], p: [yours('black_knight')] }))).toBeUndefined();
    expect(first(at({ mana: 'GG', o: [mine('aswan_jaguar', { chosenType: 'Giant' })], p: [yours('hill_giant'), yours('black_knight')] })).tgt).toBe('p-hill_giant');
  });

  it('Dwarven Warriors, Tawnos\'s Wand and Flying Carpet get a creature past the blockers', () => {
    const past = (id, mana) => first(at({ mana, o: [mine(id), mine('grizzly_bears')], p: [yours('hill_giant')] }));
    for (const [id, mana] of [['dwarven_warriors', ''], ['tawnosss_wand', 'WW'], ['flying_carpet', 'WW']]) expect(past(id, mana)).toMatchObject({ ...using(id), tgt: 'o-grizzly_bears' });
  });

  it('Mishra\'s Factory attacks an empty table and stays a land in front of a big blocker', () => {
    const s = p => at({ mana: 'WW', o: [mine('mishrass_factory')], p });
    expect(first(s([]))).toMatchObject({ ...using('mishrass_factory'), abilityId: 'factory_animate' });
    expect(first(s([yours('hill_giant')]))).toBeUndefined();
  });

  it('Tawnos\'s Weaponry and Coral Helm win a fight', () => {
    const fight = (id, mana, hand = []) => at({ mana, hand, ...inFight, o: [mine(id), mine('hill_giant')], p: [yours('pearled_unicorn'), yours('ironroot_treefolk')], fights: [['o-hill_giant', 'p-pearled_unicorn']] });
    expect(first(fight('tawnosss_weaponry', 'WW'))).toBeUndefined(); // It wins anyway.
    const close = (id, mana, hand = []) => at({ mana, hand, ...inFight, o: [mine(id), mine('hill_giant')], p: [yours('hill_giant')], fights: [['o-hill_giant', 'p-hill_giant']] });
    expect(first(close('tawnosss_weaponry', 'WW'))).toMatchObject({ ...using('tawnosss_weaponry'), tgt: 'o-hill_giant' });
    expect(first(close('coral_helm', 'WWW', ['forest']))).toMatchObject({ ...using('coral_helm'), tgt: 'o-hill_giant' });
  });

  it('a Circle of Protection stops the attacker of its color, once', () => {
    const s = at({ mana: 'WW', active: 'p', ...inFight, o: [mine('circle_of_protection_red')], p: [yours('mountain'), yours('hill_giant')], fights: [['p-hill_giant']] });
    const after = played(s);
    expect(after.turnState.damageShields.o.map(e => e.chosenSourceIid)).toEqual(['p-hill_giant']);
    expect(first({ ...after, priorityWindow: true })).toBeUndefined();
  });

  it('Samite Healer saves a creature that is one point short', () => {
    const s = at({ active: 'p', ...inFight, o: [mine('samite_healer'), mine('hill_giant')], p: [yours('hill_giant')], fights: [['p-hill_giant', 'o-hill_giant']] });
    expect(first(s)).toMatchObject({ ...using('samite_healer'), tgt: 'o-hill_giant' });
  });

  it('Sorceress Queen shrinks an unblocked attacker', () => {
    const s = at({ active: 'p', ...inFight, o: [mine('sorceress_queen')], p: [yours('craw_wurm')], fights: [['p-craw_wurm']] });
    expect(first(s)).toMatchObject({ ...using('sorceress_queen'), tgt: 'p-craw_wurm' });
  });

  it('Urza\'s Avenger takes off once, and chooses to fly', () => {
    const s = at({ o: [mine('urzass_avenger')], p: [yours('hill_giant')] });
    expect(first(s)).toMatchObject(using('urzass_avenger'));
    expect(chooseOption({ kind: 'modalChoice', options: ['banding', 'flying', 'firststrike', 'trample'].map(id => ({ id })) }, s)).toBe('flying');
    const flying = mine('urzass_avenger', { eotBuffs: [{ power: -1, toughness: -1, keywords: ['FLYING'] }] });
    expect(first(at({ o: [flying], p: [yours('hill_giant')] }))).toBeUndefined();
  });

  it('Armageddon Clock is wound back before it kills the AI', () => {
    const clock = DOOM => at({ mana: 'WWWW', phase: PHASE.UPKEEP, oLife: 6, pLife: 15, o: [mine('armageddon_clock', { counters: { DOOM } })] });
    expect(first(clock(4))).toMatchObject(using('armageddon_clock'));
    expect(first(clock(1))).toBeUndefined();
  });

  it('Instill Energy untaps a creature that has attacked, and lets a new one attack', () => {
    const energy = { iid: 'o-instill_energy', name: 'Instill Energy', mod: { keywords: ['HASTE'] }, controller: 'o' };
    const giant = over => mine('hill_giant', { enchantments: [energy], ...over });
    expect(first(at({ o: [giant({ tapped: true }), mine('instill_energy')], phase: PHASE.MAIN_2 }))).toMatchObject(using('instill_energy'));
    expect(aiDecide(at({ o: [giant({ summoningSick: true })], phase: PHASE.COMBAT_ATTACKERS }))).toContainEqual({ type: 'DECLARE_ATTACKER', iid: 'o-hill_giant' });
  });
});

describe('@engine AI card knowledge: looking a turn ahead', () => {
  const attackers = s => aiDecide(s).filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid);
  const blockers = s => aiDecide(s).filter(a => a.type === 'DECLARE_BLOCKER').map(a => [a.blId, a.attId]);
  const lions = n => Array.from({ length: n }, (_, i) => mine('savannah_lions', { iid: `lion${i}` }));

  it('stays home when the counterattack would kill it, and goes when it is safe or wins', () => {
    const s = over => at({ phase: PHASE.COMBAT_ATTACKERS, o: [mine('phantom_monster')], p: [yours('hill_giant', { tapped: true })], ...over });
    expect(attackers(s({ oLife: 3 }))).toEqual([]);
    expect(attackers(s({ oLife: 20 }))).toEqual(['o-phantom_monster']);
    expect(attackers(s({ oLife: 3, pLife: 3 }))).toEqual(['o-phantom_monster']);
  });

  it('does not trade hits when the player finishes first', () => {
    const s = pLife => at({ phase: PHASE.COMBAT_ATTACKERS, oLife: 11, pLife, o: [mine('war_mammoth')], p: [
      ...lions(3).map(c => ({ ...c, controller: 'p', tapped: true })), yours('hill_giant', { tapped: true })] });
    expect(attackers(s(17))).toEqual([]);
    expect(attackers(s(3))).toEqual(['o-war_mammoth']);
  });

  it('blocks with two when that kills an attacker for less than it is worth', () => {
    const s = o => ({ ...at({ active: 'p', phase: PHASE.COMBAT_BLOCKERS, o, p: [yours('craw_wurm')], fights: [['p-craw_wurm']] }), priorityWindow: false });
    expect(blockers(s([mine('hill_giant'), mine('hurloon_minotaur', { toughness: 5 })]))).toHaveLength(2);
    expect(blockers(s(lions(2)))).toEqual([]);
  });

  it('casts a creature before a Tome when the player is about to break through', () => {
    const s = p => at({ hand: ['jayemdae_tome', 'wall_of_air'], mana: 'UUUUU', oLife: 6, p });
    expect(first(s([yours('hill_giant')]))).toMatchObject(using('wall_of_air'));
  });

  it('a spell that waits in hand takes no mana from the others', () => {
    expect(first(at({ hand: ['howl_from_beyond', 'hill_giant'], mana: 'BBBBR' }))).toMatchObject(using('hill_giant'));
  });

  it('Healing Salve waits until it saves the AI', () => {
    const s = oLife => at({ hand: ['healing_salve'], mana: 'W', active: 'p', ...inFight, oLife, p: [yours('hill_giant')], fights: [['p-hill_giant']] });
    expect(first(s(3))).toMatchObject({ ...using('healing_salve'), tgt: 'o' });
    expect(first(s(12))).toBeUndefined();
    expect(first(at({ hand: ['healing_salve'], mana: 'W' }))).toBeUndefined();
  });
});

describe('@engine Enemy decks', () => {
  const enemies = [...ROSTER, ...HENCHMAN_TABLE];

  it('each of the 49 enemies has a deck of their own', () => {
    expect(new Set(enemies.map(e => e.archKey)).size).toBe(49);
    expect(Object.values(ARCHETYPES).filter(a => a.from)).toHaveLength(49);
  });

  it.each(enemies.map(e => [e.name, e.archKey]))('%s: 60 cards or a few more that the duel can handle, at most 4 of each', (_, key) => {
    const { deck, from } = ARCHETYPES[key];
    expect(from.length).toBeGreaterThan(0);
    expect(deck.length).toBeGreaterThanOrEqual(60);
    expect(deck.length).toBeLessThanOrEqual(66);
    expect(deck.filter(id => !getCardById(id))).toEqual([]);
    expect(unsupportedCards(deck.map(getCardById))).toEqual([]);
    const basics = Object.values(BASICS);
    for (const id of new Set(deck)) if (!basics.includes(id)) expect(deck.filter(c => c === id).length, id).toBeLessThanOrEqual(4);
  });
});

describe('@engine AI card knowledge: found by playing whole duels', () => {
  it('Channel pays with life for a creature that is out of reach', () => {
    const s = at({ hand: ['colossus_of_sardia'], mana: 'GGG' });
    s.o.channelActive = true;
    const after = played(s);
    expect(onBoard(after, 'o-colossus_of_sardia')).toBeDefined();
    expect(after.o.life).toBe(14);
  });

  it('Phantasmal Terrain opens the way for merfolk with their lord', () => {
    const s = at({ theirs: 'WW', o: [mine('lord_of_atlantis'), mine('merfolk_of_the_pearl_trident')] });
    const options = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].map(id => ({ id, label: id }));
    expect(chooseOption({ kind: 'basicLandTypeChoice', targetIid: 'p-land0', options }, s)).toBe('Island');
  });

  it('casts the better creature when both use the same mana', () => {
    expect(first(at({ hand: ['drain_life', 'pit_scorpion', 'hypnotic_specter'], mana: 'BBB' }))).toMatchObject(using('hypnotic_specter'));
  });

  it('keeps Swords to Plowshares for more than a small creature', () => {
    const s = p => at({ hand: ['swords_to_plowshares'], mana: 'W', p });
    expect(first(s([yours('drudge_skeletons')]))).toBeUndefined();
    expect(first(s([yours('drudge_skeletons'), yours('royal_assassin')])).tgt).toBe('p-royal_assassin');
  });

  it('does not walk into Royal Assassin for a little damage', () => {
    const s = p => at({ phase: PHASE.COMBAT_ATTACKERS, o: [mine('phantom_monster')], p });
    expect(aiDecide(s([yours('royal_assassin')])).some(a => a.type === 'DECLARE_ATTACKER')).toBe(false);
    expect(aiDecide(s([yours('royal_assassin', { tapped: true })])).some(a => a.type === 'DECLARE_ATTACKER')).toBe(true);
  });

  it('casts Ball Lightning for its one attack, not to keep it', () => {
    const cast = over => first(at({ hand: ['ball_lightning'], mana: 'RRR', ...over }));
    expect(cast({})).toMatchObject(using('ball_lightning'));
    expect(cast({ p: [yours('grizzly_bears')] })).toMatchObject(using('ball_lightning'));
    expect(cast({ phase: PHASE.MAIN_2 })).toBeUndefined();
    expect(cast({ p: [yours('wall_of_stone')] })).toBeUndefined();
    expect(cast({ p: [yours('white_knight')] })).toBeUndefined();
    expect(cast({ p: [yours('wall_of_stone', { tapped: true })] })).toMatchObject(using('ball_lightning'));
  });

  it('always attacks with Ball Lightning, even when it has to defend itself', () => {
    const s = at({ phase: PHASE.COMBAT_ATTACKERS, oLife: 3, o: [mine('ball_lightning', { summoningSick: true })], p: [yours('hill_giant'), yours('hill_giant', { iid: 'second' })] });
    expect(aiDecide(s).filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid)).toEqual(['o-ball_lightning']);
  });
});

describe('@engine AI card knowledge: cards of the original decks that it had no use for', () => {
  const attack = { phase: PHASE.COMBAT_ATTACKERS };
  const giants = over => ({ mana: 'R', o: [mine('helm_of_chatzuk'), mine('monss_goblin_raiders'), mine('hill_giant')], p: [yours('hill_giant')], ...over });

  it('Helm of Chatzuk gives banding to a small attacker, and it shields the best one', () => {
    const s = at(giants());
    expect(first(s)).toMatchObject({ ...using('helm_of_chatzuk'), tgt: 'o-monss_goblin_raiders' });
    const plan = aiDecide({ ...played(s), ...attack });
    expect(plan.filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid).sort()).toEqual(['o-hill_giant', 'o-monss_goblin_raiders']);
    expect(plan.find(a => a.type === 'FORM_BAND')?.iids.sort()).toEqual(['o-hill_giant', 'o-monss_goblin_raiders']);
  });

  it('Helm of Chatzuk stays unused if nothing threatens the best attacker, or if the band is no match for the blocker', () => {
    expect(first(at(giants({ p: [] })))).toBeUndefined();
    expect(first(at(giants({ p: [yours('grizzly_bears')] })))).toBeUndefined();
    // Together they don't kill what blocks them, so it would cost the Goblin for nothing.
    expect(first(at(giants({ p: [yours('force_of_nature')] })))).toBeUndefined();
    expect(first(at(giants({ p: [yours('craw_wurm')] })))).toMatchObject(using('helm_of_chatzuk'));
    expect(first(at(giants({ o: [mine('helm_of_chatzuk'), mine('hill_giant')] })))).toBeUndefined();
  });

  it('Helm of Chatzuk lets the AI choose which of its blockers takes the damage', () => {
    // The Wurm would rather kill the Angel than the Treefolk.
    const blocks = id => at({ mana: 'R', active: 'p', ...inFight, o: [mine('helm_of_chatzuk'), mine('serra_angel'), mine(id)], p: [yours('craw_wurm', { toughness: 9, power: 5 })],
      fights: [['p-craw_wurm', 'o-serra_angel'], ['p-craw_wurm', `o-${id}`]] });
    expect(first(blocks('grizzly_bears'))).toBeUndefined(); // The Bears die first anyway.
    expect(first(blocks('ironroot_treefolk'))).toMatchObject(using('helm_of_chatzuk'));
  });

  it('Lifelace turns an attacker green for a Circle of Protection', () => {
    const s = (over = {}) => at({ hand: ['lifelace'], mana: 'GG', active: 'p', ...inFight, o: [mine('circle_of_protection_green')], p: [yours('serra_angel')], fights: [['p-serra_angel']], ...over });
    expect(first(s())).toMatchObject({ ...using('lifelace'), tgt: 'p-serra_angel' });
    const laced = { ...played(s()), priorityWindow: true };
    expect(first(laced)).toMatchObject(using('circle_of_protection_green'));
    expect(played(laced).turnState.damageShields.o.map(e => e.chosenSourceIid)).toEqual(['p-serra_angel']);
    expect(first(s({ mana: 'G' }))).toBeUndefined();
    expect(first(s({ o: [] }))).toBeUndefined();
    expect(first(s({ p: [yours('craw_wurm')], fights: [['p-craw_wurm']] }))).toMatchObject(using('circle_of_protection_green'));
  });

  it('casts a Circle of Protection for the Lifelace in its hand', () => {
    const s = hand => at({ hand, mana: 'WW', theirs: 'RR' });
    expect(first(s(['circle_of_protection_green', 'lifelace']))).toMatchObject(using('circle_of_protection_green'));
    expect(first(s(['circle_of_protection_green']))).toBeUndefined();
  });

  const aimedAt = (id, spell, over) => ({ ...at({ active: 'p', o: [mine(id)], ...over }), stack: [{ id: 'spell', card: yours(spell), caster: 'p', targets: [`o-${id}`], xVal: 1 }] });
  it('a Lace saves a creature from a spell that looks at colors', () => {
    const terror = aimedAt('serra_angel', 'terror', { hand: ['deathlace'], mana: 'B' });
    expect(first(terror)).toMatchObject({ ...using('deathlace'), tgt: 'o-serra_angel' });
    expect(onBoard(played(terror), 'o-serra_angel')).toBeDefined();
    const blast = aimedAt('shivan_dragon', 'blue_elemental_blast', { hand: ['lifelace'], mana: 'G' });
    expect(onBoard(played(blast), 'o-shivan_dragon')).toBeDefined();
    expect(first(aimedAt('serra_angel', 'terror', { hand: ['lifelace'], mana: 'G' }))).toBeUndefined();
    expect(first(aimedAt('serra_angel', 'swords_to_plowshares', { hand: ['deathlace'], mana: 'B' }))).toBeUndefined();
  });

  it('Jade Monolith takes the damage for a good creature, if the AI has the life for it', () => {
    const fight = (over = {}, id = 'serra_angel') => at({ mana: 'WW', active: 'p', ...inFight, o: [mine('jade_monolith'), mine(id)], p: [yours('craw_wurm')], fights: [['p-craw_wurm', `o-${id}`]], ...over });
    expect(first(fight())).toMatchObject({ ...using('jade_monolith'), tgt: 'o-serra_angel' });
    const after = played(fight());
    expect(after.turnState.creatureDamageShields['o-serra_angel']).toMatchObject([{ chosenSourceIid: 'p-craw_wurm', redirectToPlayer: 'o' }]);
    expect(first({ ...after, priorityWindow: true })).toBeUndefined();
    expect(first(fight({ oLife: 9 }))).toBeUndefined();
    expect(first(fight({}, 'grizzly_bears'))).toBeUndefined();
    const bolt = aimedAt('hill_giant', 'lightning_bolt', { mana: 'W', o: [mine('jade_monolith'), mine('hill_giant')] });
    const saved = played(bolt);
    expect(onBoard(saved, 'o-hill_giant')).toBeDefined();
    expect(saved.o.life).toBe(17);
  });

  it('Jade Monolith also guards its attacker against the creature that blocks it', () => {
    const s = at({ mana: 'W', ...inFight, o: [mine('jade_monolith'), mine('serra_angel')], p: [yours('air_elemental'), yours('shivan_dragon')], fights: [['o-serra_angel', 'p-air_elemental']] });
    expect(played(s).turnState.creatureDamageShields['o-serra_angel']?.[0].chosenSourceIid).toBe('p-air_elemental');
  });

  it('Hurr Jackal keeps what dies from regenerating', () => {
    const s = id => at({ active: 'p', ...inFight, o: [mine('hurr_jackal'), mine('hill_giant')], p: [yours(id)], fights: [[`p-${id}`, 'o-hill_giant']] });
    expect(first(s('drudge_skeletons'))).toMatchObject({ ...using('hurr_jackal'), tgt: 'p-drudge_skeletons' });
    expect(first(s('grizzly_bears'))).toBeUndefined();
    expect(first({ ...played(s('drudge_skeletons')), priorityWindow: true })).toBeUndefined();
  });

  it('Candelabra of Tawnos untaps lands that give two mana each', () => {
    const s = (over = {}) => at({ hand: ['shivan_dragon'], mana: 'RR', o: [mine('candelabra_of_tawnos'), mine('mana_flare')], ...over });
    expect(uses(s())[0]).toMatchObject({ ...using('candelabra_of_tawnos'), xVal: 2 });
    const after = played(s());
    expect(after.o.bf.filter(c => c.id === 'mountain' && !c.tapped)).toHaveLength(2);
    expect(after.o.mana.R).toBe(2);
    expect(onBoard(played(after), 'o-shivan_dragon')).toBeDefined();
    expect(first(s({ o: [mine('candelabra_of_tawnos')] }))).toBeUndefined();
    expect(first(at({ hand: ['candelabra_of_tawnos'], mana: 'RR', o: [mine('mana_flare')] }))).toMatchObject(using('candelabra_of_tawnos'));
    expect(first(at({ hand: ['candelabra_of_tawnos'], mana: 'RR' }))).toBeUndefined();
  });
});
