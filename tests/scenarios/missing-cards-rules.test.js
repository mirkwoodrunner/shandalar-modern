/**
 * @module-tag engine
 */
// The first batch of cards that the pool listed and the game didn't have: what each does by its Oracle text.
// What the game offers to a player is in src/session, and how the AI uses them in missing-cards-ai.test.js.
import { describe, it, expect } from 'vitest';
import { canBlockDuel, castableNow, duelReducer, getPow, getTou, hasKw, landColors } from '../../src/engine/DuelCore.js';
import { getCardById } from '../../src/data/cards.js';
import { PHASE } from '../../src/engine/phases.js';
import { put, mine, theirs, many, at, go, resolve, cast, casts, use, answer, find, ids, advanceTo } from './_table.js';

describe('@engine Scenario: spells that were missing', () => {
  it('Active Volcano destroys something blue, or returns an Island', () => {
    const s = at({ hand: ['active_volcano'], o: [theirs('air_elemental'), theirs('island'), theirs('hill_giant')] });
    expect(ids(casts(s, 'p-active_volcano', 'o-air_elemental').o.gy)).toEqual(['o-air_elemental']);
    expect(ids(casts(s, 'p-active_volcano', 'o-island').o.hand)).toEqual(['o-island']);
    expect(casts(s, 'p-active_volcano', 'o-hill_giant').o.bf).toHaveLength(3);
  });

  it("Tivadar's Crusade destroys Goblins on both sides, and nothing else", () => {
    const s = at({ hand: ['tivadars_crusade'], p: [mine('scarwood_goblins')], o: [theirs('monss_goblin_raiders'), theirs('hill_giant')] });
    expect(ids([...casts(s, 'p-tivadars_crusade').p.bf, ...casts(s, 'p-tivadars_crusade').o.bf])).toEqual(['o-hill_giant']);
  });

  it('Dust to Dust exiles two artifacts', () => {
    const after = casts(at({ hand: ['dust_to_dust'], o: [theirs('sol_ring'), theirs('mox_jet')] }), 'p-dust_to_dust', 'o-sol_ring', { tgt2: 'o-mox_jet' });
    expect([after.o.bf, after.o.gy, ids(after.o.exile)]).toEqual([[], [], ['o-sol_ring', 'o-mox_jet']]);
  });

  it('Cleansing asks each player which lands are worth a point of life', () => {
    let s = casts(at({ hand: ['cleansing'], p: [mine('plains'), mine('karakas')], o: [theirs('swamp')] }), 'p-cleansing');
    expect(s.pendingChoice).toMatchObject({ kind: 'cleansing', controller: 'p' });
    s = answer(answer(s, 'p-karakas'), 'DONE');
    expect(s.pendingChoice).toMatchObject({ kind: 'cleansing', controller: 'o' });
    s = answer(s, 'DONE');
    expect([ids(s.p.bf), ids(s.o.bf), s.p.life, s.o.life]).toEqual([['p-karakas'], [], 19, 20]);
  });

  it('Hellfire costs 3 life and one more for each creature that died', () => {
    const s = casts(at({ hand: ['hellfire'], p: [mine('hill_giant'), mine('black_knight')], o: [theirs('air_elemental')] }), 'p-hellfire');
    expect([ids(s.p.bf), s.o.bf, s.p.life]).toEqual([['p-black_knight'], [], 15]);
  });

  it('Fire and Brimstone hits a player who attacked, and its caster', () => {
    const s = at({ hand: ['fire_and_brimstone'], o: [theirs('hill_giant')], active: 'o', phase: PHASE.MAIN_2 });
    s.turnState.attackedThisCombat = ['o-hill_giant'];
    const after = casts(s, 'p-fire_and_brimstone', 'o');
    expect([after.p.life, after.o.life]).toEqual([16, 16]);
  });

  it('Remove Enchantments returns your own and destroys the others on your side', () => {
    let s = at({ hand: ['remove_enchantments', 'holy_strength'], p: [mine('hill_giant'), mine('castle')], o: [theirs('crusade')], oHand: ['weakness'] });
    s = casts(s, 'p-holy_strength', 'p-hill_giant');
    s = casts({ ...s, active: 'o' }, 'o-weakness', 'p-hill_giant', {}, 'o');
    const after = casts({ ...s, active: 'p' }, 'p-remove_enchantments');
    expect(ids(after.p.hand).sort()).toEqual(['p-castle', 'p-holy_strength']);
    expect(ids(after.o.bf)).toEqual(['o-crusade']);
    expect(ids(after.o.gy)).toEqual(['o-weakness']);
    expect([getPow(find(after, 'p-hill_giant'), after), getTou(find(after, 'p-hill_giant'), after)]).toEqual([3, 3]);
  });

  it('Recall trades cards in hand for cards in the graveyard, and goes to exile', () => {
    let s = at({ hand: ['recall', 'forest', 'plains'], pGy: [mine('serra_angel'), mine('ancestral_recall')] });
    s = casts(s, 'p-recall', null, { xVal: 1 });
    expect(s.pendingChoice.kind).toBe('recall');
    s = answer(answer(s, 'p-forest'), 'p-serra_angel');
    expect([ids(s.p.hand).sort(), ids(s.p.exile)]).toEqual([['p-plains', 'p-serra_angel'], ['p-recall']]);
    expect(ids(s.p.gy).sort()).toEqual(['p-ancestral_recall', 'p-forest']);
  });

  it('{X}{X} is paid twice', () => {
    const s = at({ hand: ['recall', 'forest', 'plains'], pGy: [mine('serra_angel')], mana: 0 });
    s.p.mana.U = 4;
    expect(cast(s, 'p-recall', null, { xVal: 2 }).stack).toHaveLength(0);
    expect(cast(s, 'p-recall', null, { xVal: 1 }).p.mana.U).toBe(1);
  });

  it('Flash Counter stops only instants, and Mana Drain gives the mana back in the next main phase', () => {
    const s = at({ hand: ['flash_counter', 'mana_drain'], oHand: ['lightning_bolt', 'hill_giant'], active: 'o' });
    const giant = cast(s, 'o-hill_giant', null, {}, 'o');
    expect(cast(giant, 'p-flash_counter', giant.stack[0].id).stack).toHaveLength(1);
    const bolt = cast(s, 'o-lightning_bolt', 'p', {}, 'o');
    expect(casts(bolt, 'p-flash_counter', bolt.stack[0].id).p.life).toBe(20);

    let after = casts(giant, 'p-mana_drain', giant.stack[0].id);
    expect(ids(after.o.gy)).toEqual(['o-hill_giant']);
    after = advanceTo({ ...after, p: { ...after.p, bf: [] } }, PHASE.MAIN_1);
    expect([after.active, after.p.mana.C]).toEqual(['p', 4]);
  });

  it('Avoid Fate and Ring of Immortals protect a permanent, not the player', () => {
    const s = at({ hand: ['avoid_fate'], p: [mine('hill_giant'), mine('ring_of_immortals')], oHand: ['lightning_bolt'], active: 'o' });
    const face = cast(s, 'o-lightning_bolt', 'p', {}, 'o');
    expect(cast(face, 'p-avoid_fate', face.stack[0].id).stack).toHaveLength(1);
    const aimed = cast(s, 'o-lightning_bolt', 'p-hill_giant', {}, 'o');
    expect(find(casts(aimed, 'p-avoid_fate', aimed.stack[0].id), 'p-hill_giant').damage).toBe(0);
    expect(find(use(aimed, 'p-ring_of_immortals', aimed.stack[0].id), 'p-hill_giant').damage).toBe(0);
  });

  it('Rust counters the ability of an artifact', () => {
    const s = go(at({ hand: ['rust'], o: [theirs('rod_of_ruin')], active: 'o' }), { type: 'ACTIVATE_ABILITY', who: 'o', iid: 'o-rod_of_ruin', tgt: 'p' });
    expect(resolve(s).p.life).toBe(19);
    expect(casts(s, 'p-rust', s.stack[0].id).p.life).toBe(20);
  });

  it('Presence of the Master counters enchantment spells, whoever casts them', () => {
    const s = at({ hand: ['castle', 'hill_giant'], p: [mine('presence_of_the_master')] });
    expect(ids(casts(s, 'p-castle').p.gy)).toEqual(['p-castle']);
    expect(find(casts(s, 'p-hill_giant'), 'p-hill_giant')).toBeTruthy();
  });

  it.each([[true, 1], [false, 0]])('Nether Void asks for {3}, paid: %s', (paid, inPlay) => {
    const s = casts(at({ hand: ['hill_giant'], o: [theirs('nether_void')] }), 'p-hill_giant');
    expect(s.pendingConditionalCounter).toMatchObject({ targetCaster: 'p', cost: 3 });
    expect(resolve(go(s, { type: 'CONDITIONAL_COUNTER_CHOICE', paid })).p.bf).toHaveLength(inPlay);
  });

  it('In the Eye of Chaos asks for the mana value of an instant, and nothing for the rest', () => {
    const s = at({ hand: ['dark_banishing', 'hill_giant'], o: [theirs('in_the_eye_of_chaos'), theirs('air_elemental')] });
    expect(casts(s, 'p-dark_banishing', 'o-air_elemental').pendingConditionalCounter).toMatchObject({ cost: 3 });
    expect(find(casts(s, 'p-hill_giant'), 'p-hill_giant')).toBeTruthy();
  });

  it('Touch of Darkness paints any number of creatures until end of turn', () => {
    const s = casts(at({ hand: ['touch_of_darkness', 'terror'], o: [theirs('hill_giant'), theirs('air_elemental')] }), 'p-touch_of_darkness', 'o-hill_giant', { moreTgts: ['o-air_elemental'] });
    expect(casts(s, 'p-terror', 'o-hill_giant').o.bf).toHaveLength(2);
    expect(casts(s, 'p-terror', 'o-air_elemental').o.bf).toHaveLength(2);
  });

  it('Festival is for an opponent\'s upkeep, and nobody attacks after it', () => {
    const s = at({ hand: ['festival'], o: [theirs('hill_giant')], active: 'o', phase: PHASE.UPKEEP });
    expect(castableNow(getCardById('festival'), { ...s, phase: PHASE.MAIN_1 }, 'p')).toBe(false);
    const after = { ...casts(s, 'p-festival'), phase: PHASE.COMBAT_ATTACKERS };
    expect(go(after, { type: 'DECLARE_ATTACKER', iid: 'o-hill_giant' }).attackers).toEqual([]);
  });

  it('Teleport and Disharmony work once attackers are declared', () => {
    const own = at({ hand: ['teleport'], p: [mine('hill_giant')], o: [theirs('serra_angel')], phase: PHASE.COMBAT_AFTER_ATTACKERS, fights: [['p-hill_giant']] });
    const past = casts(own, 'p-teleport', 'p-hill_giant');
    expect(canBlockDuel(find(past, 'o-serra_angel'), find(past, 'p-hill_giant'), past.o.bf, past)).toBe(false);

    const raid = at({ hand: ['disharmony'], o: [theirs('hill_giant')], active: 'o', phase: PHASE.COMBAT_AFTER_ATTACKERS, fights: [['o-hill_giant']] });
    let taken = casts(raid, 'p-disharmony', 'o-hill_giant');
    expect([taken.attackers, ids(taken.p.bf), taken.p.bf[0]?.tapped]).toEqual([[], ['o-hill_giant'], false]);
    taken = advanceTo(taken, PHASE.UPKEEP);
    expect([ids(taken.p.bf), ids(taken.o.bf)]).toEqual([[], ['o-hill_giant']]);
  });

  it('Rapid Fire gives first strike and rampage 2', () => {
    const s = casts(at({ hand: ['rapid_fire'], p: [mine('hill_giant')] }), 'p-rapid_fire', 'p-hill_giant');
    const giant = find(s, 'p-hill_giant');
    expect([hasKw(giant, 'FIRST_STRIKE', s), hasKw(giant, 'RAMPAGE', s)]).toEqual([true, true]);
  });

  it('Transmutation switches power and toughness, and kills what had no power', () => {
    const s = at({ hand: ['transmutation'], p: [mine('giant_spider')], o: [theirs('wall_of_wood')] });
    const after = casts(s, 'p-transmutation', 'p-giant_spider');
    expect([getPow(find(after, 'p-giant_spider'), after), getTou(find(after, 'p-giant_spider'), after)]).toEqual([4, 2]);
    expect(casts(s, 'p-transmutation', 'o-wall_of_wood').o.bf).toEqual([]);
  });

  it('Part Water gives X creatures islandwalk', () => {
    const s = casts(at({ hand: ['part_water'], p: [mine('hill_giant'), mine('giant_spider')], o: [theirs('island'), theirs('air_elemental')] }), 'p-part_water', 'p-hill_giant', { xVal: 2, moreTgts: ['p-giant_spider'] });
    for (const iid of ['p-hill_giant', 'p-giant_spider']) expect(canBlockDuel(find(s, 'o-air_elemental'), find(s, iid), s.o.bf, s)).toBe(false);
  });
});

describe('@engine Scenario: lands that were missing', () => {
  it('Karakas returns a legendary creature, and nothing else', () => {
    const s = at({ p: [mine('karakas')], o: [theirs('jasmine_boreal'), theirs('hill_giant')] });
    expect(ids(use(s, 'p-karakas', 'o-jasmine_boreal', { abilityId: 'karakas_bounce' }).o.hand)).toEqual(['o-jasmine_boreal']);
    expect(use(s, 'p-karakas', 'o-hill_giant', { abilityId: 'karakas_bounce' }).o.bf).toHaveLength(2);
  });

  it('Pendelhaven is for 1/1 creatures', () => {
    const s = at({ p: [mine('pendelhaven'), mine('scryb_sprites'), mine('hill_giant')] });
    const after = use(s, 'p-pendelhaven', 'p-scryb_sprites', { abilityId: 'pendelhaven_pump' });
    expect([getPow(find(after, 'p-scryb_sprites'), after), getTou(find(after, 'p-scryb_sprites'), after)]).toEqual([2, 3]);
  });

  it('Hammerheim and Urborg take away what let a creature past', () => {
    const s = at({ p: [mine('hammerheim'), mine('urborg'), mine('swamp'), mine('hill_giant')], o: [theirs('marsh_goblins'), theirs('white_knight')] });
    const blocked = t => canBlockDuel(find(t, 'p-hill_giant'), find(t, 'o-marsh_goblins'), t.p.bf, t);
    expect([blocked(s), blocked(use(s, 'p-hammerheim', 'o-marsh_goblins', { abilityId: 'hammerheim_walks' })), blocked(use(s, 'p-urborg', 'o-marsh_goblins', { abilityId: 'urborg_walk' }))]).toEqual([false, true, true]);
    const slow = use(s, 'p-urborg', 'o-white_knight', { abilityId: 'urborg_strike' });
    expect(hasKw(find(slow, 'o-white_knight'), 'FIRST_STRIKE', slow)).toBe(false);
  });

  it('Diamond Valley makes life, not mana', () => {
    const s = at({ p: [mine('diamond_valley'), mine('giant_spider')], mana: 0 });
    expect(go(s, { type: 'TAP_LAND', who: 'p', iid: 'p-diamond_valley', mana: 'G' }).p.mana).toEqual(s.p.mana);
    const after = use(s, 'p-diamond_valley', null, { sacIid: 'p-giant_spider' });
    expect([after.p.life, ids(after.p.gy)]).toEqual([24, ['p-giant_spider']]);
  });

  it('City of Shadows makes a mana for each creature it took', () => {
    let s = at({ p: [mine('city_of_shadows'), mine('hill_giant')], mana: 0 });
    s = use(s, 'p-city_of_shadows', null, { abilityId: 'city_of_shadows_store', sacIid: 'p-hill_giant' });
    expect([ids(s.p.exile), find(s, 'p-city_of_shadows').counters.STORAGE]).toEqual([['p-hill_giant'], 1]);
    const stored = { ...s, p: { ...s.p, bf: s.p.bf.map(c => ({ ...c, tapped: false, counters: { STORAGE: 3 } })) } };
    expect(go(stored, { type: 'TAP_LAND', who: 'p', iid: 'p-city_of_shadows', mana: 'C' }).p.mana.C).toBe(3);
  });

  it.each([['PAY', 1, 1], ['DECLINE', 2, 0]])('The Tabernacle asks {1} for each creature in the upkeep: %s', (choice, mana, left) => {
    const s = at({ p: [mine('hill_giant')], o: [theirs('the_tabernacle_at_pendrell_vale')], active: 'o', phase: PHASE.END, mana: 0 });
    let t = advanceTo(s, PHASE.UPKEEP);
    expect(t.pendingUpkeepChoice).toMatchObject({ handlerKey: 'tabernacleUpkeep', cardName: 'Hill Giant' });
    t = { ...t, p: { ...t.p, mana: { ...t.p.mana, C: mana } } };
    expect(go(t, { type: 'UPKEEP_CHOICE_RESOLVE', choice }).p.bf).toHaveLength(left);
  });
});

describe('@engine Scenario: permanents that were missing', () => {
  it.each([
    ['crevasse', 'mountain', 'MOUNTAINWALK'], ['deadfall', 'forest', 'FORESTWALK'], ['great_wall', 'plains', 'PLAINSWALK'], ['quagmire', 'swamp', 'SWAMPWALK'], ['undertow', 'island', 'ISLANDWALK'],
  ])('%s lets creatures with its landwalk be blocked', (id, land, walk) => {
    const s = at({ p: [mine('hill_giant', { keywords: ['LANDWALK', walk] })], o: [theirs(land), theirs('air_elemental')] });
    const blocked = t => canBlockDuel(find(t, 'o-air_elemental'), find(t, 'p-hill_giant'), t.o.bf, t);
    expect([blocked(s), blocked({ ...s, o: { ...s.o, bf: [...s.o.bf, theirs(id)] } })]).toEqual([false, true]);
  });

  it('Concordant Crossroads gives haste, and Gravity Sphere takes flying', () => {
    const s = at({ hand: ['concordant_crossroads', 'gravity_sphere'], p: [mine('serra_angel', { summoningSick: true })] });
    const fast = casts(s, 'p-concordant_crossroads');
    expect(hasKw(find(fast, 'p-serra_angel'), 'HASTE', fast)).toBe(true);
    const low = casts(s, 'p-gravity_sphere');
    expect(hasKw(find(low, 'p-serra_angel'), 'FLYING', low)).toBe(false);
  });

  it('a new world enchantment replaces the last', () => {
    const s = casts(at({ hand: ['gravity_sphere'], o: [theirs('concordant_crossroads')] }), 'p-gravity_sphere');
    expect([ids(s.p.bf), ids(s.o.gy)]).toEqual([['p-gravity_sphere'], ['o-concordant_crossroads']]);
  });

  it('Living Plane makes every land a 1/1 creature', () => {
    const s = casts(at({ hand: ['living_plane'], p: [mine('forest')], o: [theirs('karakas')] }), 'p-living_plane');
    for (const iid of ['p-forest', 'o-karakas']) expect([getPow(find(s, iid), s), getTou(find(s, iid), s)]).toEqual([1, 1]);
  });

  const attack = (s, ...iids) => go({ ...s, phase: PHASE.COMBAT_ATTACKERS }, ...iids.map(iid => ({ type: 'DECLARE_ATTACKER', iid }))).attackers;

  it('Arboria hides a player who did nothing on their last turn', () => {
    const s = at({ p: [mine('hill_giant'), mine('arboria')] });
    expect(attack(s, 'p-hill_giant')).toEqual([]);
    expect(attack({ ...s, o: { ...s.o, busyLastTurn: true } }, 'p-hill_giant')).toEqual(['p-hill_giant']);
  });

  it('Arboria counts a spell cast on that turn', () => {
    let s = at({ p: [mine('hill_giant'), mine('arboria')], oHand: ['scryb_sprites'], active: 'o', phase: PHASE.MAIN_1 });
    expect(attack(advanceTo(s, PHASE.MAIN_1), 'p-hill_giant')).toEqual([]);
    s = casts(s, 'o-scryb_sprites', null, {}, 'o');
    expect(attack(advanceTo(s, PHASE.MAIN_1), 'p-hill_giant')).toEqual(['p-hill_giant']);
  });

  it('Caverns of Despair lets two creatures attack, and two block', () => {
    const three = who => many(put(who)('hill_giant'), 3);
    const s = at({ p: three('p'), o: [...three('o'), theirs('caverns_of_despair')] });
    expect(attack(s, 'p-hill_giant-0', 'p-hill_giant-1', 'p-hill_giant-2')).toHaveLength(2);
    const fight = at({ p: three('p'), o: [...three('o'), theirs('caverns_of_despair')], phase: PHASE.COMBAT_BLOCKERS, fights: [['p-hill_giant-0']] });
    const blocks = [0, 1, 2].map(i => ({ type: 'DECLARE_BLOCKER', blId: `o-hill_giant-${i}`, attId: 'p-hill_giant-0' }));
    expect(Object.keys(go(fight, ...blocks).blockers)).toHaveLength(2);
  });

  it('Evil Eye of Orms-by-Gore and Akron Legionnaire keep the others back', () => {
    expect(attack(at({ p: [mine('hill_giant'), mine('evil_eye_of_orms_by_gore')] }), 'p-hill_giant', 'p-evil_eye_of_orms_by_gore')).toEqual(['p-evil_eye_of_orms_by_gore']);
    expect(attack(at({ p: [mine('hill_giant'), mine('akron_legionnaire'), mine('ornithopter')] }), 'p-hill_giant', 'p-akron_legionnaire', 'p-ornithopter')).toEqual(['p-akron_legionnaire', 'p-ornithopter']);
    const s = at({ p: [mine('evil_eye_of_orms_by_gore')], o: [theirs('hill_giant'), theirs('wall_of_wood')] });
    expect(['o-hill_giant', 'o-wall_of_wood'].map(iid => canBlockDuel(find(s, iid), s.p.bf[0], s.o.bf, s))).toEqual([false, true]);
  });

  it('Arena of the Ancients taps legends and keeps them tapped', () => {
    let s = casts(at({ hand: ['arena_of_the_ancients'], o: [theirs('jasmine_boreal'), theirs('hill_giant', { tapped: true })] }), 'p-arena_of_the_ancients');
    expect(find(s, 'o-jasmine_boreal').tapped).toBe(true);
    s = advanceTo(s, PHASE.MAIN_1);
    expect(['o-jasmine_boreal', 'o-hill_giant'].map(iid => find(s, iid).tapped)).toEqual([true, false]);
  });

  it('Cursed Rack leaves the opponent four cards', () => {
    const s = at({ p: [mine('cursed_rack')], active: 'o', phase: PHASE.END });
    s.o.hand = many(theirs('forest'), 7);
    expect(advanceTo(s, PHASE.UPKEEP).o.hand).toHaveLength(4);
  });

  it.each([['stone_calendar', 'hill_giant', 3], ['planar_gate', 'hill_giant', 2], ['mana_matrix', 'castle', 2], ['mana_matrix', 'hill_giant', 4]])('with %s, %s costs %i mana', (id, spell, cost) => {
    const s = at({ hand: [spell], p: [mine(id)], mana: 0 });
    s.p.mana = { ...s.p.mana, R: 9, W: 9 };
    const after = cast(s, `p-${spell}`);
    expect(18 - after.p.mana.R - after.p.mana.W).toBe(cost);
  });

  it('Power Artifact makes abilities cheaper, but never free', () => {
    let s = casts(at({ hand: ['power_artifact'], p: [mine('rod_of_ruin')], o: [] }), 'p-power_artifact', 'p-rod_of_ruin');
    s = { ...s, p: { ...s.p, mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 1 } } };
    expect(use(s, 'p-rod_of_ruin', 'o').o.life).toBe(19);
    expect(use({ ...s, p: { ...s.p, mana: { ...s.p.mana, C: 0 } } }, 'p-rod_of_ruin', 'o').o.life).toBe(20);
  });

  it('Goblin Caves and Goblin Shrine work from a basic Mountain, and the Shrine burns as it goes', () => {
    let s = at({ hand: ['goblin_caves', 'goblin_shrine', 'disenchant'], p: [mine('mountain'), mine('scarwood_goblins')], o: [theirs('monss_goblin_raiders')] });
    s = casts(casts(s, 'p-goblin_caves', 'p-mountain'), 'p-goblin_shrine', 'p-mountain');
    expect([getPow(find(s, 'p-scarwood_goblins'), s), getTou(find(s, 'p-scarwood_goblins'), s)]).toEqual([3, 4]);
    s = casts(s, 'p-disenchant', 'p-goblin_shrine');
    expect([find(s, 'p-scarwood_goblins').damage, getPow(find(s, 'p-scarwood_goblins'), s)]).toEqual([1, 2]);
  });

  it('Ankh of Mishra punishes each land', () => {
    const s = at({ hand: ['forest'], o: [theirs('ankh_of_mishra')] });
    expect(resolve(go(s, { type: 'PLAY_LAND', who: 'p', iid: 'p-forest' })).p.life).toBe(18);
  });

  it('Underworld Dreams bites with each card an opponent draws, not its controller', () => {
    const s = at({ hand: ['ancestral_recall'], o: [theirs('underworld_dreams')] });
    expect(casts(s, 'p-ancestral_recall', 'p').p.life).toBe(17);
    expect(casts(s, 'p-ancestral_recall', 'o').o.life).toBe(20);
  });

  it('Ichneumon Druid stings from the second instant in a turn', () => {
    let s = at({ hand: [], o: [theirs('ichneumon_druid')] });
    s.p.hand = many(mine('lightning_bolt'), 2);
    s = casts(s, 'p-lightning_bolt-0', 'o');
    expect(s.p.life).toBe(20);
    expect(casts(s, 'p-lightning_bolt-1', 'o').p.life).toBe(16);
  });

  it('Electric Eel shocks its controller as it enters, and with its ability', () => {
    let s = casts(at({ hand: ['electric_eel'] }), 'p-electric_eel');
      expect(s.p.life).toBe(19);
    s = use(s, 'p-electric_eel');
    expect([s.p.life, getPow(find(s, 'p-electric_eel'), s)]).toEqual([18, 3]);
  });

  it('Dark Heart of the Wood and Horror of Horrors are paid with lands', () => {
    const s = at({ p: [mine('dark_heart_of_the_wood'), mine('horror_of_horrors'), mine('forest'), mine('swamp'), mine('black_knight')] });
    const fed = use(s, 'p-dark_heart_of_the_wood', null, { abilityId: 'dark_heart_life', sacIid: 'p-forest' });
    expect([fed.p.life, ids(fed.p.gy)]).toEqual([23, ['p-forest']]);
    expect(use(s, 'p-dark_heart_of_the_wood', null, { abilityId: 'dark_heart_life', sacIid: 'p-swamp' }).p.life).toBe(20);
    expect(find(use(s, 'p-horror_of_horrors', 'p-black_knight', { abilityId: 'horror_regenerate', sacIid: 'p-swamp' }), 'p-black_knight').regenerating).toBe(true);
  });

  it('Orc General sends one ahead for the others', () => {
    const s = use(at({ p: [mine('orc_general'), mine('ironclaw_orcs'), mine('monss_goblin_raiders')] }), 'p-orc_general', null, { abilityId: 'orc_general_charge', sacIid: 'p-monss_goblin_raiders' });
    expect(['p-orc_general', 'p-ironclaw_orcs'].map(iid => getPow(find(s, iid), s))).toEqual([2, 3]);
    expect(ids(s.p.gy)).toEqual(['p-monss_goblin_raiders']);
  });

  it('Necropolis grows by the mana value of what it exiles', () => {
    const s = use(at({ p: [mine('necropolis')], pGy: [mine('hill_giant')] }), 'p-necropolis', null, { abilityId: 'necropolis_grow', sacIid: 'p-hill_giant' });
    expect([getTou(find(s, 'p-necropolis'), s), ids(s.p.exile)]).toEqual([5, ['p-hill_giant']]);
  });

  it("Tormod's Crypt, Grave Robbers and Eater of the Dead empty graveyards", () => {
    const oGy = [theirs('sol_ring'), theirs('hill_giant')];
    const s = at({ p: [mine('tormods_crypt'), mine('grave_robbers'), mine('eater_of_the_dead', { tapped: true })], oGy });
    expect(use(s, 'p-tormods_crypt', 'o').o.gy).toEqual([]);
    const robbed = use(s, 'p-grave_robbers', 'o-sol_ring');
    expect([ids(robbed.o.gy), robbed.p.life]).toEqual([['o-hill_giant'], 22]);
    const eaten = use(s, 'p-eater_of_the_dead', 'o-hill_giant');
    expect([ids(eaten.o.gy), find(eaten, 'p-eater_of_the_dead').tapped]).toEqual([['o-sol_ring'], false]);
  });

  it('Skull of Orm, Living Armor and Standing Stones', () => {
    const s = at({ p: [mine('skull_of_orm'), mine('living_armor'), mine('standing_stones'), mine('hill_giant')], pGy: [mine('castle'), mine('sol_ring')] });
    expect(ids(use(s, 'p-skull_of_orm', 'p-castle').p.hand)).toEqual(['p-castle']);
    const armed = use(s, 'p-living_armor', 'p-hill_giant');
    expect([getPow(find(armed, 'p-hill_giant'), armed), getTou(find(armed, 'p-hill_giant'), armed)]).toEqual([3, 7]);
    const paid = use(s, 'p-standing_stones', null, { chosenColor: 'U' });
    expect([paid.p.life, paid.p.mana.U]).toEqual([19, s.p.mana.U + 1]);
  });

  it('Tower of Coireall gets past Walls only', () => {
    const s = use(at({ p: [mine('tower_of_coireall'), mine('hill_giant')], o: [theirs('wall_of_wood'), theirs('giant_spider')] }), 'p-tower_of_coireall', 'p-hill_giant');
    expect(['o-wall_of_wood', 'o-giant_spider'].map(iid => canBlockDuel(find(s, iid), find(s, 'p-hill_giant'), s.o.bf, s))).toEqual([false, true]);
  });

  it('Scarwood Hag gives forestwalk and takes it', () => {
    const s = at({ p: [mine('scarwood_hag'), mine('hill_giant')], o: [theirs('shanodin_dryads')] });
    const gave = use(s, 'p-scarwood_hag', 'p-hill_giant', { abilityId: 'hag_give' });
    expect(hasKw(find(gave, 'p-hill_giant'), 'FORESTWALK', gave)).toBe(true);
    const took = use(s, 'p-scarwood_hag', 'o-shanodin_dryads', { abilityId: 'hag_take' });
    expect(hasKw(find(took, 'o-shanodin_dryads'), 'FORESTWALK', took)).toBe(false);
  });

  it("Gaea's Touch puts one Forest a turn onto the battlefield, or becomes {G}{G}", () => {
    let s = at({ p: [mine('gaeas_touch')], mana: 0 });
    s.p.hand = many(mine('forest'), 2);
    s = use(s, 'p-gaeas_touch', null, { abilityId: 'gaeas_touch_forest' });
    s = use(s, 'p-gaeas_touch', null, { abilityId: 'gaeas_touch_forest' });
    expect([s.p.bf.length, s.p.hand.length, s.landsPlayed]).toEqual([2, 1, 0]);
    const spent = use(s, 'p-gaeas_touch');
    expect([spent.p.mana.G, ids(spent.p.gy)]).toEqual([2, ['p-gaeas_touch']]);
  });

  it('Goblin Wizard calls Goblins and wards them', () => {
    const s = at({ hand: ['goblin_king', 'hill_giant', 'swords_to_plowshares'], p: [mine('goblin_wizard')] });
    const asked = use(s, 'p-goblin_wizard', null, { abilityId: 'goblin_wizard_call' });
    expect(asked.pendingChoice.options.map(o => o.id)).toEqual(['p-goblin_king', 'NONE']);
    expect(find(answer(asked, 'p-goblin_king'), 'p-goblin_king')).toBeTruthy();
    const warded = use(s, 'p-goblin_wizard', 'p-goblin_wizard', { abilityId: 'goblin_wizard_ward' });
    expect(find(casts(warded, 'p-swords_to_plowshares', 'p-goblin_wizard'), 'p-goblin_wizard')).toBeTruthy();
  });

  it('Willow Satyr holds a legend for as long as it stays tapped', () => {
    const s = use(at({ p: [mine('willow_satyr')], o: [theirs('jasmine_boreal'), theirs('hill_giant')] }), 'p-willow_satyr', 'o-jasmine_boreal');
    expect(ids(s.p.bf)).toEqual(['p-willow_satyr', 'o-jasmine_boreal']);
    const shattered = casts({ ...s, p: { ...s.p, hand: [mine('lightning_bolt')] } }, 'p-lightning_bolt', 'p-willow_satyr');
    expect(ids(shattered.o.bf).sort()).toEqual(['o-hill_giant', 'o-jasmine_boreal']);
  });

  it('Preacher takes the creature that the opponent chooses', () => {
    const s = use(at({ p: [mine('preacher')], o: [theirs('hill_giant'), theirs('scryb_sprites')] }), 'p-preacher');
    expect(s.pendingChoice).toMatchObject({ kind: 'preacher', controller: 'o' });
    expect(ids(answer(s, 'o-scryb_sprites').p.bf)).toEqual(['p-preacher', 'o-scryb_sprites']);
  });

  it('Sentinel and Lesser Werewolf size up whoever they fight', () => {
    const fight = card => at({ p: [mine(card)], o: [theirs('hill_giant'), theirs('craw_wurm')], phase: PHASE.COMBAT_AFTER_BLOCKERS, fights: [[`p-${card}`, 'o-hill_giant']] });
    const sentinel = use(fight('sentinel'), 'p-sentinel', 'o-hill_giant');
    expect(getTou(find(sentinel, 'p-sentinel'), sentinel)).toBe(4);
    expect(getTou(find(advanceTo(sentinel, PHASE.UPKEEP), 'p-sentinel'), sentinel)).toBe(4);
    const wolf = use(fight('lesser_werewolf'), 'p-lesser_werewolf', 'o-hill_giant');
    expect([getPow(find(wolf, 'p-lesser_werewolf'), wolf), getTou(find(wolf, 'o-hill_giant'), wolf)]).toEqual([1, 2]);
    expect(getTou(find(use(fight('lesser_werewolf'), 'p-lesser_werewolf', 'o-craw_wurm'), 'o-craw_wurm'), wolf)).toBe(4);
  });

  it('Triassic Egg hatches with two counters', () => {
    let s = at({ hand: ['craw_wurm'], p: [mine('triassic_egg')], pGy: [mine('serra_angel')] });
    s = use(s, 'p-triassic_egg');
    expect(find(s, 'p-triassic_egg').counters.HATCHLING).toBe(1);
    const [handAb, gyAb] = getCardById('triassic_egg').activatedAbilities.map(a => a.id);
    expect(use(s, 'p-triassic_egg', 'p-serra_angel', { abilityId: gyAb }).p.gy).toHaveLength(1);
    s = { ...s, p: { ...s.p, bf: s.p.bf.map(c => ({ ...c, counters: { HATCHLING: 2 } })) } };
    expect(ids(use(s, 'p-triassic_egg', 'p-serra_angel', { abilityId: gyAb }).p.bf)).toEqual(['p-serra_angel']);
    expect(ids(answer(use(s, 'p-triassic_egg', null, { abilityId: handAb }), 'p-craw_wurm').p.bf)).toEqual(['p-craw_wurm']);
  });

  it('Shimian Night Stalker takes the damage meant for its controller', () => {
    let s = at({ p: [mine('shimian_night_stalker')], o: [theirs('hill_giant')], active: 'o', phase: PHASE.COMBAT_AFTER_BLOCKERS, fights: [['o-hill_giant']] });
    s = use(s, 'p-shimian_night_stalker', 'o-hill_giant');
    s = advanceTo(s, PHASE.COMBAT_END);
    expect([s.p.life, find(s, 'p-shimian_night_stalker').damage]).toEqual([20, 3]);
  });

  it('Quarum Trench Gnomes turn a Plains colorless for good', () => {
    const s = use(at({ p: [mine('quarum_trench_gnomes')], o: [theirs('plains')] }), 'p-quarum_trench_gnomes', 'o-plains');
    expect(landColors(find(s, 'o-plains'), s)).toEqual(['C']);
  });
});
