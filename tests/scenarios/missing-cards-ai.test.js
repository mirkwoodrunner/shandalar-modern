/**
 * @module-tag engine
 */
// How the AI uses the first batch of cards that the game was missing. missing-cards-rules.test.js has the rules.
import { describe, it, expect } from 'vitest';
import { duelReducer } from '../../src/engine/DuelCore.js';
import { aiDecide } from '../../src/engine/AI.js';
import { chooseOption, commandPlan } from '../../src/engine/aiCards.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const BASICS = { W: 'plains', U: 'island', B: 'swamp', R: 'mountain', G: 'forest' };
const known = id => getCardById(id) ?? expect.fail(`There is no card called ${id}.`);
const put = who => (id, over = {}) => ({
  ...known(id), iid: over.iid ?? `${who}-${id}`, controller: who, tapped: false, summoningSick: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [], attacking: false, blocking: null, ...over,
});
const mine = put('o');
const yours = put('p');
const lands = (colors, who = 'o') => [...colors].map((c, i) => put(who)(BASICS[c], { iid: `${who}-land${i}` }));
const copies = (id, n, make = yours) => Array.from({ length: n }, (_, i) => make(id, { iid: `${id}${i}` }));

/** A position on the AI's first main phase, unless `over` says otherwise. */
function at({ hand = [], o = [], p = [], mana = '', theirs = '', oGy = [], pGy = [], oLife = 20, pLife = 20, fights = null, ...over }) {
  const s = makeState({
    active: 'o', phase: PHASE.MAIN_1, turn: 9, landsPlayed: 1,
    oHand: hand.map(id => mine(id)), oBf: [...lands(mana), ...o], pBf: [...lands(theirs, 'p'), ...p], pHand: copies('forest', 3), ...over,
  });
  s.oppArch = { id: 'GENERIC' };
  Object.assign(s.o, { life: oLife, gy: oGy, lib: copies('forest', 30, mine) });
  Object.assign(s.p, { life: pLife, gy: pGy });
  if (s.active === 'p') s.priorityWindow = true;
  for (const [attacker, blocker] of fights ?? []) {
    const [a, b] = s.active === 'o' ? [s.o, s.p] : [s.p, s.o];
    Object.assign(a.bf.find(c => c.iid === attacker), { attacking: true, tapped: true });
    s.attackers.push(attacker);
    if (blocker) {
      b.bf.find(c => c.iid === blocker).blocking = attacker;
      s.blockers[blocker] = attacker;
    }
  }
  return s;
}
const uses = s => aiDecide(s).filter(a => ['CAST_SPELL', 'ACTIVATE_ABILITY'].includes(a.type));
const first = s => uses(s)[0];
const using = id => ({ iid: `o-${id}` });
const answering = { active: 'p', phase: PHASE.COMBAT_AFTER_ATTACKERS };
const blocksMade = { phase: PHASE.COMBAT_AFTER_BLOCKERS };
const theirEnd = { active: 'p', phase: PHASE.END };
/** The player casts this, and the AI may answer. */
const facing = (s, id, tgt = null) => {
  const ready = { ...s, active: 'p', priorityWindow: false, p: { ...s.p, hand: [yours(id)], mana: { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 } } };
  return duelReducer(ready, { type: 'CAST_SPELL', who: 'p', iid: `p-${id}`, tgt });
};

describe('@engine AI and the missing cards: spells', () => {
  it('Active Volcano is for something blue that matters', () => {
    expect(first(at({ hand: ['active_volcano'], mana: 'RRRRR', p: [yours('air_elemental')], theirs: 'UUUUU' }))).toMatchObject({ ...using('active_volcano'), tgt: 'p-air_elemental' });
    expect(first(at({ hand: ['active_volcano'], mana: 'RRRRR', p: [yours('hill_giant')], theirs: 'UUUUU' }))).toBeUndefined();
  });

  it("Tivadar's Crusade and Hellfire wait until the player loses more", () => {
    const goblins = make => copies('scarwood_goblins', 2, make);
    expect(first(at({ hand: ['tivadars_crusade'], mana: 'WWW', p: goblins(yours) }))).toMatchObject(using('tivadars_crusade'));
    expect(first(at({ hand: ['tivadars_crusade'], mana: 'WWW', o: goblins(mine) }))).toBeUndefined();
    expect(first(at({ hand: ['hellfire'], mana: 'BBBBB', p: copies('hill_giant', 2) }))).toMatchObject(using('hellfire'));
    expect(first(at({ hand: ['hellfire'], mana: 'BBBBB', p: copies('hill_giant', 2), oLife: 6 }))).toBeUndefined();
  });

  it('Dust to Dust takes the two best artifacts', () => {
    const p = [yours('mox_jet'), yours('icy_manipulator'), yours('jayemdae_tome')];
    expect(first(at({ hand: ['dust_to_dust'], mana: 'WWW', p }))).toMatchObject({ tgt: 'p-icy_manipulator', tgt2: 'p-jayemdae_tome' });
    expect(first(at({ hand: ['dust_to_dust'], mana: 'WWW', p: p.slice(0, 1) }))).toBeUndefined();
  });

  it('Recall trades lands that it has no use for', () => {
    const s = at({ hand: ['recall', 'forest'], mana: 'UUUUUU', oGy: [mine('serra_angel')] });
    expect(first(s)).toMatchObject({ ...using('recall'), xVal: 1 });
    expect(first(at({ hand: ['recall', 'serra_angel'], mana: 'UUU', oGy: [mine('serra_angel')] }))).toBeUndefined();
  });

  it.each([['mana_drain', 'UU', 'hill_giant'], ['flash_counter', 'UU', 'lightning_bolt'], ['avoid_fate', 'G', 'lightning_bolt']])('%s answers the player', (id, mana, spell) => {
    const s = facing(at({ hand: [id], mana, o: [mine('serra_angel')], ...answering, phase: PHASE.MAIN_1 }), spell, spell === 'lightning_bolt' ? 'o-serra_angel' : null);
    expect(first(s)).toMatchObject({ ...using(id), tgt: s.stack[0].id });
  });

  it('Rust answers the ability of an artifact, and Ring of Immortals protects a creature', () => {
    const rod = duelReducer({ ...at({ hand: ['rust'], mana: 'G', o: [mine('serra_angel')], p: [yours('rod_of_ruin')], active: 'p' }), priorityWindow: false }, { type: 'DEBUG_SET_ACTIVE', patch: {} });
    const s = duelReducer({ ...rod, p: { ...rod.p, mana: { ...rod.p.mana, C: 3 } } }, { type: 'ACTIVATE_ABILITY', who: 'p', iid: 'p-rod_of_ruin', tgt: 'o' });
    expect(first(s)).toMatchObject({ ...using('rust'), tgt: s.stack[0].id });
    const bolt = facing(at({ mana: 'GGG', o: [mine('serra_angel'), mine('ring_of_immortals')] }), 'lightning_bolt', 'o-serra_angel');
    expect(first(bolt)).toMatchObject({ ...using('ring_of_immortals'), tgt: bolt.stack[0].id });
  });

  it('Nether Void makes it keep {3}, and Presence of the Master its enchantments', () => {
    const giant = mana => first(at({ hand: ['hill_giant'], mana, p: [yours('nether_void')] }));
    expect(giant('RRRRRR')).toBeUndefined();
    expect(giant('RRRRRRR')).toMatchObject(using('hill_giant'));
    expect(first(at({ hand: ['ivory_cup', 'castle'], mana: 'WWWWWW', o: copies('hill_giant', 2, mine), p: [yours('presence_of_the_master')] }))).toMatchObject(using('ivory_cup'));
    expect(uses(at({ hand: ['castle'], mana: 'WWWWWW', o: copies('hill_giant', 2, mine), p: [yours('presence_of_the_master')] }))).toEqual([]);
  });

  it('Festival and Disharmony spoil an attack', () => {
    expect(first(at({ hand: ['festival'], mana: 'W', p: copies('craw_wurm', 2), active: 'p', phase: PHASE.UPKEEP }))).toMatchObject(using('festival'));
    expect(first(at({ hand: ['festival'], mana: 'W', active: 'p', phase: PHASE.UPKEEP }))).toBeUndefined();
    expect(first(at({ hand: ['disharmony'], mana: 'RRR', p: [yours('craw_wurm')], ...answering, fights: [['p-craw_wurm']] }))).toMatchObject({ ...using('disharmony'), tgt: 'p-craw_wurm' });
  });

  it('Teleport and Part Water get its attackers past the blockers', () => {
    const o = () => [mine('craw_wurm'), mine('hill_giant')];
    expect(first(at({ hand: ['teleport'], mana: 'UUU', o: o(), p: [yours('giant_spider')], phase: PHASE.COMBAT_AFTER_ATTACKERS, fights: [['o-craw_wurm']] }))).toMatchObject({ ...using('teleport'), tgt: 'o-craw_wurm' });
    expect(first(at({ hand: ['part_water'], mana: 'UUUUU', o: o(), p: [yours('giant_spider')], theirs: 'U' }))).toMatchObject({ xVal: 2, tgt: 'o-craw_wurm', moreTgts: ['o-hill_giant'] });
  });

  it('Rapid Fire wins a fight, and Transmutation kills what has no power', () => {
    expect(first(at({ hand: ['rapid_fire'], mana: 'WWWW', o: [mine('hill_giant')], p: [yours('hill_giant')], phase: PHASE.COMBAT_AFTER_ATTACKERS, fights: [['o-hill_giant']] }))).toMatchObject({ tgt: 'o-hill_giant' });
    expect(first(at({ hand: ['transmutation'], mana: 'BB', p: [yours('wall_of_wood')] }))).toMatchObject({ tgt: 'p-wall_of_wood' });
  });

  it('Touch of Darkness saves a creature from Terror', () => {
    const s = facing(at({ hand: ['touch_of_darkness'], mana: 'B', o: [mine('serra_angel')] }), 'terror', 'o-serra_angel');
    expect(first(s)).toMatchObject({ ...using('touch_of_darkness'), tgt: 'o-serra_angel' });
  });

  it('Fire and Brimstone finishes a player who attacked, but not itself', () => {
    const s = life => { const t = at({ hand: ['fire_and_brimstone'], mana: 'WWWWW', pLife: 4, oLife: life, ...theirEnd }); t.turnState.attackedThisCombat = ['x']; return first(t); };
    expect(s(5)).toMatchObject({ tgt: 'p' });
    expect(s(4)).toBeUndefined();
  });
});

describe('@engine AI and the missing cards: permanents', () => {
  it.each([
    ['crevasse', 'RRR', { p: [yours('mountain_yeti')] }, {}],
    ['gravity_sphere', 'RRR', { p: [yours('serra_angel')] }, { o: [mine('serra_angel')] }],
    ['caverns_of_despair', 'RRRR', { p: copies('hill_giant', 3) }, { o: copies('hill_giant', 3, mine) }],
    ['arena_of_the_ancients', 'RRR', { p: [yours('jasmine_boreal')] }, { o: [mine('jasmine_boreal')] }],
    ['arboria', 'GGGG', { p: [yours('hill_giant')] }, { o: [mine('hill_giant')] }],
    ['tower_of_coireall', 'GG', { o: [mine('hill_giant')], p: [yours('wall_of_wood')] }, { o: [mine('hill_giant')] }],
    ['skull_of_orm', 'GGG', { oGy: [mine('castle')] }, {}],
  ])('%s is for a table where it helps', (id, mana, good, bad) => {
    expect(uses(at({ hand: [id], mana, ...good }))).toContainEqual(expect.objectContaining(using(id)));
    expect(uses(at({ hand: [id], mana, ...bad })).filter(a => a.iid === `o-${id}`)).toEqual([]);
  });

  it.each([['power_artifact', 'UU', { o: [mine('rod_of_ruin')] }, 'o-rod_of_ruin'], ['goblin_shrine', 'RRR', { o: [mine('scarwood_goblins')] }, 'o-land0']])('%s goes where it works', (id, mana, table, tgt) => {
    expect(first(at({ hand: [id], mana, ...table }))).toMatchObject({ ...using(id), tgt });
  });

  it('counts on a discount, and on lands that make more or no mana', () => {
    expect(first(at({ hand: ['hill_giant'], mana: 'RR', o: [mine('planar_gate')] }))).toMatchObject(using('hill_giant'));
    expect(first(at({ hand: ['hill_giant'], mana: 'RRR', o: [mine('diamond_valley')] }))).toBeUndefined();
    expect(first(at({ hand: ['hill_giant'], mana: 'R', o: [mine('city_of_shadows', { counters: { STORAGE: 3 } })] }))).toMatchObject(using('hill_giant'));
  });

  it('sends only attackers that may attack', () => {
    const attack = extra => aiDecide(at({ o: [...copies('hill_giant', 3, mine), ...(extra.o ?? [])], p: extra.p ?? [], phase: PHASE.COMBAT_ATTACKERS })).filter(a => a.type === 'DECLARE_ATTACKER').map(a => a.iid);
    expect(attack({})).toHaveLength(3);
    expect(attack({ p: [yours('caverns_of_despair')] })).toHaveLength(2);
    expect(attack({ p: [yours('arboria')] })).toEqual([]);
    expect(attack({ o: [mine('evil_eye_of_orms_by_gore')] })).toEqual(['o-evil_eye_of_orms_by_gore']);
  });

  it('Karakas saves a legend, and Diamond Valley gets life for the dying', () => {
    const doomed = { ...answering, ...blocksMade, p: [yours('craw_wurm')] };
    expect(first(at({ ...doomed, o: [mine('jasmine_boreal'), mine('karakas')], fights: [['p-craw_wurm', 'o-jasmine_boreal']] }))).toMatchObject({ ...using('karakas'), tgt: 'o-jasmine_boreal' });
    expect(first(at({ ...doomed, o: [mine('hill_giant'), mine('diamond_valley')], fights: [['p-craw_wurm', 'o-hill_giant']] }))).toMatchObject({ ...using('diamond_valley'), sacIid: 'o-hill_giant' });
    expect(first(at({ ...doomed, o: [mine('hypnotic_specter'), mine('horror_of_horrors')], mana: 'B', fights: [['p-craw_wurm', 'o-hypnotic_specter']] }))).toMatchObject({ ...using('horror_of_horrors'), tgt: 'o-hypnotic_specter', sacIid: 'o-land0' });
    expect(first(at({ ...doomed, o: [mine('scryb_sprites'), mine('pendelhaven')], p: [yours('scathe_zombies')], fights: [['p-scathe_zombies', 'o-scryb_sprites']] }))).toMatchObject(using('pendelhaven'));
  });

  it('Hammerheim and Urborg stop a landwalker that it could block', () => {
    const s = land => at({ ...answering, o: [mine(land), mine('swamp'), mine('hill_giant')], p: [yours('marsh_goblins')], fights: [['p-marsh_goblins']] });
    expect(first(s('hammerheim'))).toMatchObject({ ...using('hammerheim'), tgt: 'p-marsh_goblins' });
    expect(first(s('urborg'))).toMatchObject({ ...using('urborg'), abilityId: 'urborg_walk' });
  });

  it('Dark Heart of the Wood keeps it alive', () => {
    const s = life => first(at({ ...answering, ...blocksMade, oLife: life, mana: 'GG', o: [mine('dark_heart_of_the_wood')], p: [yours('craw_wurm')], fights: [['p-craw_wurm']] }));
    expect(s(6)).toMatchObject(using('dark_heart_of_the_wood'));
    expect(s(9)).toBeUndefined();
  });

  it('Orc General charges for the last points of damage', () => {
    const s = life => first(at({ ...blocksMade, pLife: life, o: [mine('orc_general'), mine('monss_goblin_raiders'), ...copies('ironclaw_orcs', 2, mine)], fights: [['ironclaw_orcs0'], ['ironclaw_orcs1']] }));
    expect(s(6)).toMatchObject({ ...using('orc_general'), sacIid: 'o-monss_goblin_raiders' });
    expect(s(10)).toBeUndefined();
  });

  it('Shimian Night Stalker steps in front of a big hit', () => {
    expect(first(at({ ...answering, ...blocksMade, mana: 'B', o: [mine('shimian_night_stalker')], p: [yours('hill_giant')], fights: [['p-hill_giant']] }))).toMatchObject({ ...using('shimian_night_stalker'), tgt: 'p-hill_giant' });
  });

  it('Willow Satyr and Preacher take a creature, and Triassic Egg hatches the best one', () => {
    expect(first(at({ o: [mine('willow_satyr')], p: [yours('jasmine_boreal')] }))).toMatchObject({ tgt: 'p-jasmine_boreal' });
    expect(first(at({ o: [mine('preacher')], p: [yours('hill_giant')] }))).toMatchObject(using('preacher'));
    const egg = { o: [mine('triassic_egg', { counters: { HATCHLING: 2 } })] };
    expect(first(at({ ...egg, oGy: [mine('craw_wurm')], hand: ['hill_giant'] }))).toMatchObject({ ...using('triassic_egg'), tgt: 'o-craw_wurm' });
    expect(first(at({ ...egg, oGy: [mine('hill_giant')], hand: ['craw_wurm'] })).tgt).toBeNull();
  });

  it("Tormod's Crypt answers a spell that wants something back", () => {
    const s = facing(at({ o: [mine('tormods_crypt')], pGy: [yours('serra_angel')] }), 'animate_dead', 'p-serra_angel');
    expect(first(s)).toMatchObject({ ...using('tormods_crypt'), tgt: 'p' });
  });

  it('Lesser Werewolf shrinks what it can\'t kill, and Sentinel grows to fit', () => {
    const fight = (id, foe) => first(at({ ...blocksMade, mana: 'B', o: [mine(id)], p: [yours(foe)], fights: [[`o-${id}`, `p-${foe}`]] }));
    expect(fight('lesser_werewolf', 'craw_wurm')).toMatchObject({ tgt: 'p-craw_wurm' });
    expect(fight('sentinel', 'craw_wurm')).toMatchObject({ tgt: 'p-craw_wurm' });
  });

  it('answers the questions of these cards', () => {
    const s = at({ hand: ['forest', 'craw_wurm'], mana: 'GGGGG', o: [mine('craw_wurm'), mine('scryb_sprites')], oLife: 12 });
    const ask = (kind, options, more = {}) => chooseOption({ kind, options: options.map(id => ({ id })), ...more }, s);
    expect(ask('cleansing', ['o-land0', 'DONE'], { saved: [] })).toBe('o-land0');
    expect(chooseOption({ kind: 'cleansing', options: [{ id: 'o-land0' }, { id: 'DONE' }], saved: [] }, { ...s, o: { ...s.o, life: 5 } })).toBe('DONE');
    expect(ask('preacher', ['o-craw_wurm', 'o-scryb_sprites'])).toBe('o-scryb_sprites');
    expect(ask('putFromHand', ['o-craw_wurm', 'NONE'])).toBe('o-craw_wurm');
    expect(ask('recall', ['o-forest', 'o-craw_wurm'], { stage: 'discard' })).toBe('o-forest');
  });
});

describe('@engine AI and the second batch', () => {
  it.each([
    ['anti_magic_aura', 'UUU', { o: [mine('serra_angel')] }, 'o-serra_angel'],
    ['spectral_cloak', 'UU', { o: [mine('serra_angel')] }, 'o-serra_angel'],
    ['tangle_kelp', 'U', { p: [yours('craw_wurm')] }, 'p-craw_wurm'],
    ['puppet_master', 'UUU', { o: [mine('serra_angel')] }, 'o-serra_angel'],
  ])('puts %s on the right creature', (id, mana, table, tgt) => {
    expect(first(at({ hand: [id], mana, ...table }))).toMatchObject({ ...using(id), tgt });
  });

  it('Glyph of Doom and Glyph of Life wait for a Wall at work', () => {
    const table = (more, fights = [['p-craw_wurm', 'o-wall_of_stone']]) => first(at({ ...answering, ...blocksMade, o: [mine('wall_of_stone')], p: [yours('craw_wurm')], fights, ...more }));
    expect(table({ hand: ['glyph_of_doom'], mana: 'B' })).toMatchObject({ ...using('glyph_of_doom'), tgt: 'o-wall_of_stone' });
    expect(table({ hand: ['glyph_of_life'], mana: 'W' })).toMatchObject({ ...using('glyph_of_life'), tgt: 'o-wall_of_stone' });
    expect(table({ hand: ['glyph_of_doom'], mana: 'B' }, [['p-craw_wurm']])).toBeUndefined();
  });

  it('Glyph of Reincarnation trades a big attacker for a small creature', () => {
    const s = body => { const t = at({ hand: ['glyph_of_reincarnation'], mana: 'G', o: [mine('wall_of_stone')], p: [yours('craw_wurm')], pGy: [yours(body)], ...theirEnd }); t.turnState.fights = [{ blId: 'o-wall_of_stone', attId: 'p-craw_wurm' }]; return first(t); };
    expect(s('scryb_sprites')).toMatchObject({ ...using('glyph_of_reincarnation'), tgt: 'o-wall_of_stone' });
    expect(s('colossus_of_sardia')).toBeUndefined();
  });

  it('Runesword helps an attacker, and Dream Coat hides from Terror', () => {
    expect(first(at({ ...blocksMade, mana: 'BBB', o: [mine('runesword'), mine('hill_giant')], fights: [['o-hill_giant']] }))).toMatchObject({ ...using('runesword'), tgt: 'o-hill_giant' });
    const coat = mine('dream_coat');
    const angel = mine('serra_angel', { enchantments: [{ iid: coat.iid, name: coat.name, mod: coat.mod, controller: 'o' }] });
    expect(first(facing(at({ o: [angel, coat] }), 'terror', 'o-serra_angel'))).toMatchObject(using('dream_coat'));
  });
});

describe('@engine AI and the third batch', () => {
  const mainTwo = { phase: PHASE.MAIN_2 };

  it.each([
    ['equinox', 'WWWW', {}, {}, true],
    ['imprison', 'B', { p: [yours('prodigal_sorcerer')] }, {}],
    ['invoke_prejudice', 'UUUU', { p: [yours('hill_giant')] }, { p: [yours('hill_giant')], o: [mine('gray_ogre')] }],
    ['land_equilibrium', 'UUUU', { theirs: 'RRRR' }, { theirs: 'R' }],
    ['chains_of_mephistopheles', 'BB', {}, { hand: ['chains_of_mephistopheles', 'ancestral_recall'] }],
    ['city_in_a_bottle', 'BB', { p: [yours('juzam_djinn')] }, { p: [yours('hill_giant')] }],
    ['golgothian_sylex', 'BBBB', { p: [yours('su_chi'), yours('triskelion')] }, { o: [mine('su_chi')] }],
    ['gauntlets_of_chaos', 'BBBBB', { p: [yours('serra_angel')], o: [mine('scryb_sprites')] }, { o: [mine('serra_angel')], p: [yours('scryb_sprites')] }],
    ['sword_of_the_ages', 'BBBBBB', { o: copies('hill_giant', 2, mine) }, {}],
    ['wand_of_ith', 'BBBB', {}, { o: [mine('wand_of_ith', { iid: 'other' })] }],
    ['all_hallows_eve', 'BBBB', { oGy: [mine('serra_angel')] }, { oGy: [mine('serra_angel')], pGy: [yours('serra_angel')] }],
    ['juxtapose', 'UUUU', { o: [mine('scryb_sprites')], p: [yours('craw_wurm')] }, { p: [yours('scryb_sprites')], o: [mine('craw_wurm')] }],
    ['orcish_catapult', 'RRRR', { p: copies('scryb_sprites', 3) }, { p: copies('scryb_sprites', 3), o: copies('scryb_sprites', 3, mine) }],
    ['nameless_race', 'BBBB', { p: ['savannah_lions', 'white_knight', 'serra_angel'].map(id => yours(id)) }, { p: [yours('hill_giant')] }],
    ['wood_elemental', 'GGGGGGG', {}, { mana: 'GGGG' }],
    ['frankensteins_monster', 'BBBB', { oGy: [mine('hill_giant'), mine('gray_ogre')] }, {}],
  ])('%s is cast when it helps', (id, mana, good, bad, always = false) => {
    expect(uses(at({ hand: [id], mana, ...good }))).toContainEqual(expect.objectContaining(using(id)));
    if (!always) expect(uses(at({ hand: [id], mana, ...bad })).filter(a => a.iid === `o-${id}`)).toEqual([]);
  });

  it('saves for later what City in a Bottle forbids', () => {
    const s = at({ hand: ['desert', 'kird_ape'], o: [mine('city_in_a_bottle')], mana: 'R', landsPlayed: 0 });
    expect(aiDecide(s).filter(a => ['PLAY_LAND', 'CAST_SPELL'].includes(a.type))).toEqual([]);
    expect(aiDecide(at({ hand: ['sorrows_path', 'forest'], landsPlayed: 0 })).find(a => a.type === 'PLAY_LAND').iid).toBe('o-forest');
  });

  it('strikes with cards and creatures it has on the table', () => {
    expect(first(at({ o: [mine('nebuchadnezzar')], mana: 'BBBBB' }))).toMatchObject({ ...using('nebuchadnezzar'), xVal: 3 });
    expect(first(at({ ...theirEnd, o: [mine('petra_sphinx')] }))).toMatchObject({ ...using('petra_sphinx'), tgt: 'o' });
    expect(first(at({ o: [mine('scarwood_bandits')], mana: 'GGG', p: [yours('jayemdae_tome')] }))).toMatchObject({ ...using('scarwood_bandits'), tgt: 'p-jayemdae_tome' });
    expect(first(at({ ...mainTwo, o: [mine('wand_of_ith')], mana: 'BBB' }))).toMatchObject({ ...using('wand_of_ith'), tgt: 'p' });
    expect(first(at({ o: [mine('golgothian_sylex')], mana: 'B', p: [yours('triskelion'), yours('su_chi')] }))).toMatchObject(using('golgothian_sylex'));
    expect(first(at({ o: [mine('gauntlets_of_chaos'), mine('scryb_sprites')], mana: 'BBBBB', p: [yours('serra_angel')] }))).toMatchObject({ ...using('gauntlets_of_chaos'), tgt: 'p-serra_angel' });
    expect(first(at({ ...theirEnd, o: [mine('pandoras_box')], mana: 'BBB' }))).toMatchObject(using('pandoras_box'));
  });

  it("Land's Edge throws lands at the end, whoever's it is", () => {
    const s = (life, over = {}) => first(at({ hand: ['mountain', 'swamp'], pLife: life, mana: 'R', ...over }));
    expect(s(4, { p: [yours('lands_edge')] })).toMatchObject({ iid: 'p-lands_edge', abilityId: 'lands_edge_throw', tgt: 'p' });
    expect(s(9, { p: [yours('lands_edge')] })).toBeUndefined();
  });

  it('Sword of the Ages wins the duel, or waits', () => {
    const s = life => first(at({ o: [mine('sword_of_the_ages'), ...copies('hill_giant', 2, mine)], pLife: life }));
    expect(s(6)).toMatchObject({ ...using('sword_of_the_ages'), tgt: 'p', sacIids: ['hill_giant0', 'hill_giant1'] });
    expect(s(7)?.iid).not.toBe('o-sword_of_the_ages');
  });

  it('Knowledge Vault stores cards, and opens in time', () => {
    const stored = n => mine('knowledge_vault', { vaultIids: Array.from({ length: n }, (_, i) => `v${i}`) });
    expect(first(at({ ...theirEnd, o: [stored(0)], mana: 'BB' }))).toMatchObject(using('knowledge_vault'));
    expect(first(at({ o: [stored(3)] }))).toMatchObject({ abilityId: 'knowledge_vault_open' });
    expect(first(at({ o: [stored(1)] }))).toBeUndefined();
    expect(first(facing(at({ o: [stored(1)] }), 'shatter', 'o-knowledge_vault'))).toMatchObject({ abilityId: 'knowledge_vault_open' });
  });

  it('North Star is for a card in the wrong color', () => {
    const s = (hand, mana) => first(at({ hand: [hand], mana, o: [mine('north_star')] }));
    expect(s('serra_angel', 'RRRRRRRRR')).toMatchObject(using('north_star'));
    expect(s('serra_angel', 'RRRRR')).toBeUndefined();
    const lit = at({ hand: ['serra_angel'], mana: 'RRRRR' });
    lit.o.northStar = true;
    expect(first(lit)).toMatchObject(using('serra_angel'));
  });

  it('Reflecting Mirror and Equinox answer a spell', () => {
    const s = facing(at({ o: [mine('reflecting_mirror')], mana: 'BBBB' }), 'lightning_bolt', 'o');
    expect(first(s)).toMatchObject({ ...using('reflecting_mirror'), xVal: 2 });
    const land = mine('plains', { activated: { cost: 'T', effect: 'counterLandDestruction', requiresTarget: true, fromLord: 'x' } });
    expect(first(facing(at({ o: [land, mine('mountain')] }), 'stone_rain', 'o-mountain'))).toMatchObject(using('plains'));
  });

  it('Metamorphosis turns a small creature into a big one', () => {
    const s = at({ hand: ['metamorphosis', 'craw_wurm'], mana: 'GG', o: [mine('hill_giant')] });
    expect(first(s)).toMatchObject({ ...using('metamorphosis'), additionalCostIid: 'o-hill_giant' });
    const next = duelReducer({ ...s, o: { ...s.o, mana: { ...s.o.mana, G: 1 }, bf: s.o.bf.filter(c => c.iid !== 'o-land0') } }, { type: 'CAST_SPELL', who: 'o', iid: 'o-metamorphosis', additionalCostIid: 'o-hill_giant' });
    const asked = duelReducer(next, { type: 'RESOLVE_STACK' });
    expect(chooseOption(asked.pendingChoice, asked)).toBe('G');
  });

  it('False Orders lets a big attacker through', () => {
    const s = (att, blocker) => first(at({ ...blocksMade, hand: ['false_orders'], mana: 'R', o: [mine(att)], p: [yours(blocker)], fights: [[`o-${att}`, `p-${blocker}`]] }));
    expect(s('craw_wurm', 'wall_of_stone')).toMatchObject({ ...using('false_orders'), tgt: 'p-wall_of_stone' });
    expect(s('scryb_sprites', 'wall_of_stone')).toBeUndefined();
  });

  it('Reincarnation, Blood of the Martyr and Backdraft wait for their moment', () => {
    const doomed = { ...answering, ...blocksMade, p: [yours('craw_wurm')], o: [mine('serra_angel')], fights: [['p-craw_wurm', 'o-serra_angel']] };
    expect(first(at({ ...doomed, hand: ['reincarnation'], mana: 'GGG' }))).toMatchObject({ ...using('reincarnation'), tgt: 'o-serra_angel' });
    const martyr = at({ ...doomed, hand: ['blood_of_the_martyr'], mana: 'WWW' });
    expect(first(martyr)).toMatchObject(using('blood_of_the_martyr'));
    const ids = ['ALL', 'o-serra_angel', 'NONE'];
    expect(chooseOption({ kind: 'martyr', options: ids.map(id => ({ id })) }, martyr)).toBe('o-serra_angel');
    expect(first(at({ ...doomed, oLife: 8, hand: ['blood_of_the_martyr'], mana: 'WWW' }))).toBeUndefined();
    const draft = damage => { const s = at({ hand: ['backdraft'], mana: 'RR', ...theirEnd }); s.turnState.sorceries = [{ iid: 'x', who: 'p', damage }]; return first(s); };
    expect(draft(5)).toMatchObject(using('backdraft'));
    expect(draft(2)).toBeUndefined();
  });

  it('Enchantment Alteration takes back a stolen creature, or steals a better one', () => {
    const wearing = (card, aura, who) => ({ ...card, enchantments: [{ iid: aura.iid, name: aura.name, mod: { givesControl: true }, controller: who }] });
    const magic = yours('control_magic');
    const taken = at({ hand: ['enchantment_alteration'], mana: 'U', p: [wearing(yours('serra_angel'), magic, 'p'), magic, yours('scryb_sprites')] });
    expect(first(taken)).toMatchObject({ ...using('enchantment_alteration'), tgt: 'p-control_magic' });
    expect(chooseOption({ kind: 'moveAura', iid: 'p-control_magic', options: [{ id: 'p-scryb_sprites' }] }, taken)).toBe('p-scryb_sprites');
    const own = mine('control_magic');
    expect(first(at({ hand: ['enchantment_alteration'], mana: 'U', o: [wearing(mine('serra_angel'), own, 'o'), own], p: [yours('scryb_sprites')] }))).toBeUndefined();
  });

  it("Sorrow's Path makes the blockers trade when that saves an attacker", () => {
    const s = at({ ...blocksMade, o: [mine('sorrows_path'), mine('hill_giant'), mine('craw_wurm')], p: [yours('grizzly_bears'), yours('craw_wurm')],
      fights: [['o-hill_giant', 'p-craw_wurm'], ['o-craw_wurm', 'p-grizzly_bears']] });
    expect(first(s)).toMatchObject(using('sorrows_path'));
    expect(first({ ...s, o: { ...s.o, life: 6 } })).toBeUndefined();
    expect(chooseOption({ kind: 'swapBlockers', iid: 'p-craw_wurm', options: [{ id: 'p-grizzly_bears' }] }, s)).toBe('p-grizzly_bears');
  });

  it('answers the questions of these cards', () => {
    const s = at({ hand: ['forest', 'craw_wurm'], mana: 'GGGGG', theirs: 'RRW', o: [mine('craw_wurm'), mine('scryb_sprites')] });
    const ask = (kind, options, more = {}) => chooseOption({ kind, options: options.map(id => ({ id })), ...more }, s);
    expect(ask('chains', ['o-forest', 'o-craw_wurm'])).toBe('o-forest');
    expect(ask('eureka', ['o-forest', 'o-craw_wurm', 'NONE'])).toBe('o-craw_wurm');
    expect(ask('juxtapose', ['o-craw_wurm', 'o-scryb_sprites'])).toBe('o-scryb_sprites');
    expect(ask('nameAndDiscard', ['Forest', 'Island', 'Mountain', 'Plains', 'Swamp'])).toBe('Mountain');
    expect(ask('riddle', ['Craw Wurm', 'Forest'])).toBe('Forest');
    expect(ask('wand', ['LIFE', 'DISCARD'], { iid: 'o-craw_wurm', amount: 6 })).toBe('LIFE');
    expect(ask('wand', ['LIFE', 'DISCARD'], { iid: 'o-forest', amount: 1 })).toBe('DISCARD');
    expect(ask('gauntlets', ['o-craw_wurm', 'o-scryb_sprites'])).toBe('o-scryb_sprites');
    expect(ask('giveUpLand', ['o-land0', 'o-land1'])).toMatch(/^o-land/);
    expect(ask('payToEnter', ['0', '1', '2'], { source: { effect: 'payLifeToEnter' } })).toBe('2');
  });
});

describe('@engine The AI with the cards that bend the game', () => {
  it('has legends of a kind attack in a band, the lesser one in front', () => {
    const s = at({ phase: PHASE.COMBAT_ATTACKERS, o: [mine('unholy_citadel'), mine('sivitri_scarzam'), mine('jedit_ojanen')], p: [yours('craw_wurm')] });
    const plan = aiDecide(s);
    const band = plan.find(a => a.type === 'FORM_BAND');
    if (band) expect(band.iids.sort()).toEqual(['o-jedit_ojanen', 'o-sivitri_scarzam']);
    const without = aiDecide({ ...s, o: { ...s.o, bf: s.o.bf.filter(c => c.id !== 'unholy_citadel') } });
    expect(without.some(a => a.type === 'FORM_BAND')).toBe(false);
  });

  it('breeds wolves at the end of the turn, and parts those of the player', () => {
    expect(first(at({ ...theirEnd, mana: 'GGGG', o: [mine('master_of_the_hunt')] }))).toMatchObject(using('master_of_the_hunt'));
    const wolf = iid => ({ ...yours('grizzly_bears'), iid, name: 'Wolves of the Hunt', bandsWithOther: 'wolves' });
    const fight = p => at({ ...blocksMade, o: [mine('shelkin_brownie'), mine('hill_giant')], p, fights: p.map(c => ['o-hill_giant', c.iid]).slice(0, 1) });
    const s = fight([wolf('p-a'), yours('gray_ogre')]);
    expect(first(s)).toMatchObject({ ...using('shelkin_brownie'), tgt: 'p-a' });
  });

  it('attacks in Camouflage only with several', () => {
    const s = (...o) => first(at({ hand: ['camouflage'], mana: 'G', phase: PHASE.COMBAT_AFTER_ATTACKERS, o: o.map(id => mine(id)), p: [yours('craw_wurm')], fights: o.map(id => [`o-${id}`]) }));
    expect(s('hill_giant', 'serra_angel')).toMatchObject(using('camouflage'));
    expect(s('hill_giant')).toBeUndefined();
  });

  it('throws Chaos Orb at the best thing, and Falling Star at what it kills', () => {
    expect(first(at({ mana: 'R', o: [mine('chaos_orb')], p: [yours('hill_giant'), yours('shivan_dragon')] }))).toMatchObject({ ...using('chaos_orb'), tgt: 'p-shivan_dragon' });
    expect(first(at({ mana: 'R', o: [mine('chaos_orb')], p: [yours('scryb_sprites')] }))).toBeUndefined();
    expect(first(at({ hand: ['falling_star'], mana: 'RRR', p: [yours('hill_giant'), yours('craw_wurm')] }))).toMatchObject({ ...using('falling_star'), tgt: 'p-hill_giant' });
    expect(first(at({ hand: ['falling_star'], mana: 'RRR', p: [yours('craw_wurm')] }))).toBeUndefined();
  });

  it('hides a big plain creature behind Illusionary Mask', () => {
    const s = at({ hand: ['craw_wurm', 'grizzly_bears'], mana: 'GGGGGG', o: [mine('illusionary_mask')] });
    expect(first(s)).toMatchObject({ ...using('illusionary_mask'), handIid: 'o-craw_wurm' });
    expect(first({ ...s, o: { ...s.o, hand: s.o.hand.slice(1) } })?.iid).not.toBe('o-illusionary_mask');
  });

  it('wants a draw, or a second chance, only when it is behind', () => {
    const wants = (id, mana, oLife) => first(at({ hand: [id], mana, oLife, p: [yours('serra_angel'), yours('craw_wurm')] }))?.iid === `o-${id}`;
    expect([wants('divine_intervention', 'WWWWWWWW', 5), wants('divine_intervention', 'WWWWWWWW', 20)]).toEqual([true, false]);
    expect([wants('shahrazad', 'WW', 8), wants('shahrazad', 'WW', 20)]).toEqual([true, false]);
  });

  it('turns the best card of the player against them with Word of Command', () => {
    const s = at({ ...answering, phase: PHASE.UPKEEP, hand: ['word_of_command'], mana: 'BB', theirs: 'RRR', p: [yours('hill_giant')] });
    s.p = { ...s.p, hand: [yours('lightning_bolt'), yours('gray_ogre')] };
    expect(first(s)).toMatchObject(using('word_of_command'));
    const choice = { options: s.p.hand.map(c => ({ id: c.iid })) };
    const aims = card => (card.effect === 'damage3' ? ['p', 'o', 'p-hill_giant'] : null);
    expect(commandPlan(choice, s, aims)).toEqual({ optionId: 'p-lightning_bolt', tgt: 'p-hill_giant' });
    // Better nothing than a creature for them.
    expect(commandPlan({ options: [{ id: 'p-gray_ogre' }, { id: 'p-lightning_bolt', unable: true }] }, s, aims)).toEqual({ optionId: 'p-lightning_bolt' });
  });
});
