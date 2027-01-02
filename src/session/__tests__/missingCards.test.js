/**
 * @module-tag engine
 */
// What a player is offered and asked for the cards that the game was missing until 2026-12-26.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getCardById } from '../../data/cards.js';
import { createDuelHost } from '../duelHost.js';
import { createDuelFlow } from '../duelFlow.js';

let host;
let flow;
const parse = json => JSON.parse(json);
const act = action => parse(flow.act(JSON.stringify(action)));
function untilAsked() {
  for (;;) {
    const step = parse(flow.next());
    if (step.waiting) return step;
  }
}
const real = (id, controller = 'p', over = {}) => {
  const card = getCardById(id) ?? expect.fail(`There is no card called ${id}.`);
  return { ...card, iid: id, controller, tapped: false, summoningSick: false, damage: 0, counters: {}, enchantments: [], eotBuffs: [], ...over };
};
const copies = (id, n, controller = 'p') => Array.from({ length: n }, (_, i) => real(id, controller, { iid: `${controller}-${id}${i}` }));
/** Puts the duel in a set position, by default the player's main phase. */
function position(p, o = {}, rest = {}) {
  const s = host.current();
  host.apply({
    type: 'DEBUG_SET_ACTIVE',
    patch: { phase: 'MAIN_1', active: 'p', stack: [], priorityWindow: false, priorityPasser: null, ...rest, p: { ...s.p, hand: [], bf: [], ...p }, o: { ...s.o, hand: [], bf: [], ...o } },
  });
}
const start = (...at) => { position(...at); return untilAsked(); };
const offer = ({ waiting }, iid) => waiting.playable?.filter(o => o.iid === iid && o.kind !== 'mana') ?? [];
const ids = ({ waiting }) => waiting.options.map(o => o.id).filter(id => id !== 'cancel');
const table = view => view.battlefield.map(c => c.iid);
const choose = id => { act({ type: 'choose', id }); return untilAsked(); };
const play = (iid, more = {}) => { act({ type: 'play', iid, ...more }); return untilAsked(); };

beforeEach(() => {
  host = createDuelHost();
  flow = createDuelFlow(host);
  flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE' }));
  untilAsked();
  act({ type: 'keep' });
  untilAsked();
});
afterEach(() => host.end());

describe('@engine The missing cards in the duel flow', () => {
  it('asks for the second artifact of Dust to Dust, and offers it only with two around', () => {
    const p = { hand: [real('dust_to_dust')], bf: copies('plains', 3) };
    expect(offer(start(p, { bf: [real('sol_ring', 'o')] }), 'dust_to_dust')).toEqual([]);
    expect(offer(start(p, { bf: [real('sol_ring', 'o'), real('mox_jet', 'o'), real('hill_giant', 'o')] }), 'dust_to_dust')[0].targets).toEqual(['sol_ring', 'mox_jet']);
    const asked = play('dust_to_dust', { target: 'sol_ring' });
    expect(asked.waiting.title).toBe('Dust to Dust: choose another artifact to exile');
    expect(ids(asked)).toEqual(['mox_jet']);
    expect(table(choose('mox_jet').view)).not.toContain('mox_jet');
  });

  it('asks for as many more creatures as the X of Part Water', () => {
    const bf = [...copies('island', 5), real('hill_giant'), real('air_elemental'), real('giant_spider')];
    expect(offer(start({ hand: [real('part_water')], bf }), 'part_water')[0].maxX).toBe(2);
    const asked = play('part_water', { target: 'hill_giant', x: 2 });
    expect([asked.waiting.title, ids(asked)]).toEqual(['Part Water: choose another target creature (1 to go)', ['air_elemental', 'giant_spider']]);
    choose('giant_spider');
    expect(host.current().p.bf.filter(c => c.eotBuffs.length).map(c => c.iid)).toEqual(['hill_giant', 'giant_spider']);
  });

  it('lets the player stop choosing for Touch of Darkness', () => {
    start({ hand: [real('touch_of_darkness')], bf: [...copies('swamp', 1), real('hill_giant'), real('air_elemental')] });
    const asked = play('touch_of_darkness', { target: 'hill_giant' });
    expect(ids(asked)).toEqual(['done', 'air_elemental']);
    choose('done');
    expect(host.current().p.bf.filter(c => c.eotBuffs.length).map(c => c.iid)).toEqual(['hill_giant']);
  });

  it('pays {X}{X} for Recall, up to the cards in hand', () => {
    const p = lands => ({ hand: [real('recall'), real('forest'), real('plains')], gy: [real('serra_angel')], bf: copies('island', lands) });
    expect([3, 4, 5, 9].map(n => offer(start(p(n)), 'recall')[0].maxX)).toEqual([1, 1, 2, 2]);
    start(p(3));
    const discard = play('recall', { x: 1 });
    expect(ids(discard)).toEqual(['forest', 'plains']);
    const back = choose('plains');
    const { view } = back.waiting.kind === 'choice' ? choose('serra_angel') : back;
    expect(view.you.hand.map(c => c.iid).sort()).toEqual(['forest', 'serra_angel']);
  });

  it('asks which lands to keep from Cleansing', () => {
    start({ hand: [real('cleansing')], bf: copies('plains', 3) });
    const asked = play('cleansing');
    expect(ids(asked)).toEqual(expect.arrayContaining(['p-plains0', 'DONE']));
    const life = asked.view.you.life;
    choose('p-plains0');
    const { view } = choose('DONE');
    expect([table(view), view.you.life]).toEqual([['p-plains0'], life - 1]);
  });

  it('offers a counterspell only for what it can counter', () => {
    const cards = ['flash_counter', 'avoid_fate', 'mana_drain'];
    const facing = (id, target) => {
      position({ hand: cards.map(c => real(c)), bf: [...copies('island', 4), ...copies('forest', 2), real('hill_giant')] }, { hand: [real(id, 'o')], bf: [], mana: { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 } }, { active: 'o' });
      host.apply({ type: 'CAST_SPELL', who: 'o', iid: id, tgt: target });
      const step = untilAsked();
      return cards.filter(c => offer(step, c).length);
    };
    expect(facing('craw_wurm', null)).toEqual(['mana_drain']);
    expect(facing('lightning_bolt', 'p')).toEqual(['flash_counter', 'mana_drain']);
    expect(facing('lightning_bolt', 'hill_giant')).toEqual(cards);
  });

  it('asks what to give up as the price of an ability', () => {
    const step = start({ bf: [real('diamond_valley'), real('hill_giant'), real('giant_spider')] });
    expect(offer(step, 'diamond_valley')).toHaveLength(1);
    const asked = play('diamond_valley');
    expect([asked.waiting.title, ids(asked)]).toEqual(['Diamond Valley: choose a creature to sacrifice', ['hill_giant', 'giant_spider']]);
    expect(choose('giant_spider').view.you.life).toBe(step.view.you.life + 4);
    expect(offer(start({ bf: [real('diamond_valley')] }), 'diamond_valley')).toEqual([]);
  });

  it('offers Karakas for mana and for legends', () => {
    expect(offer(start({ bf: [real('karakas')] }, { bf: [real('hill_giant', 'o')] }), 'karakas')).toEqual([]);
    expect(offer(start({ bf: [real('karakas')] }, { bf: [real('jasmine_boreal', 'o')] }), 'karakas')[0].targets).toEqual(['jasmine_boreal']);
    expect(play('karakas', { target: 'jasmine_boreal' }).view.battlefield.map(c => c.iid)).toEqual(['karakas']);
  });

  it('asks for {1} for each creature under the Tabernacle', () => {
    let step = start({ bf: [real('hill_giant'), real('giant_spider'), ...copies('mountain', 1)] }, { bf: [real('the_tabernacle_at_pendrell_vale', 'o')] }, { phase: 'END', active: 'o' });
    expect(step.waiting).toMatchObject({ kind: 'choice', title: 'The Tabernacle: you may pay for Giant Spider' });
    step = choose('PAY');
    // The Mountain paid for the Spider, and there is nothing left for the Giant.
    expect(table(step.view)).toEqual(expect.arrayContaining(['giant_spider']));
    expect(table(step.view)).not.toContain('hill_giant');
  });

  it('allows two attackers and two blockers under Caverns of Despair', () => {
    start({ bf: [real('caverns_of_despair'), ...copies('hill_giant', 3)] });
    act({ type: 'toCombat' });
    expect(untilAsked().waiting).toMatchObject({ kind: 'attack', most: 2 });
    const three = copies('hill_giant', 3).map(c => c.iid);
    expect(() => act({ type: 'attack', iids: three })).toThrow('No more than two');
    act({ type: 'attack', iids: three.slice(0, 2) });

    const step = start({ bf: [real('caverns_of_despair'), ...copies('hill_giant', 3)] }, { bf: [real('craw_wurm', 'o', { attacking: true, tapped: true })] }, { active: 'o', phase: 'COMBAT_BLOCKERS', attackers: ['craw_wurm'], blockers: {} });
    expect(step.waiting).toMatchObject({ kind: 'block', most: 2 });
    expect(() => act({ type: 'block', blocks: Object.fromEntries(three.map(iid => [iid, ['craw_wurm']])) })).toThrow('No more than two');
  });

  it('lets the AI trade an artifact with Transmute Artifact', () => {
    const o = { hand: [real('transmute_artifact', 'o')], bf: [real('mox_jet', 'o'), ...copies('island', 6, 'o')], lib: [real('mox_ruby', 'o'), real('jayemdae_tome', 'o'), real('colossus_of_sardia', 'o')] };
    const { view } = start({}, o, { active: 'o', landsPlayed: 1 });
    expect(view.battlefield.filter(c => !c.land).map(c => c.iid)).toEqual(['jayemdae_tome']);
    expect(host.current().o.gy.map(c => c.iid).sort()).toEqual(['mox_jet', 'transmute_artifact']);
  });

  it('keeps creatures home that may not attack', () => {
    start({ bf: [real('evil_eye_of_orms_by_gore'), real('hill_giant')] });
    act({ type: 'toCombat' });
    expect(untilAsked().waiting.attackers).toEqual(['evil_eye_of_orms_by_gore']);
  });

  it('keeps walkers home from a player behind Island Sanctuary', () => {
    start({ bf: [real('hill_giant'), real('serra_angel')] }, { islandSanctuaryProtected: true });
    act({ type: 'toCombat' });
    expect(untilAsked().waiting.attackers).toEqual(['serra_angel']);
  });

  it('lets Clone copy Lurker, which nothing can target', () => {
    const table = { bf: copies('island', 4) };
    const lurker = { bf: [real('lurker', 'o'), real('hill_giant', 'o')] };
    expect(offer(start({ ...table, hand: [real('clone')] }, lurker), 'clone')[0].targets).toEqual(['lurker', 'hill_giant']);
    expect(play('clone', { target: 'lurker' }).view.battlefield.filter(c => c.id === 'lurker')).toHaveLength(2);
  });

  it('counts discounts and taxes in what it offers', () => {
    const giant = (lands, ...others) => offer(start({ hand: [real('hill_giant')], bf: [...copies('mountain', lands), ...others] }), 'hill_giant').length;
    expect([giant(3), giant(2, real('planar_gate')), giant(1, real('planar_gate'))]).toEqual([0, 1, 0]);
  });

  it('offers no mana from Diamond Valley, and all that City of Shadows has stored', () => {
    const giant = land => offer(start({ hand: [real('hill_giant')], bf: [...copies('mountain', 1), land] }), 'hill_giant').length;
    expect(giant(real('city_of_shadows', 'p', { counters: { STORAGE: 3 } }))).toBe(1);
    expect(giant(real('city_of_shadows'))).toBe(0);
    expect(offer(start({ hand: [real('gray_ogre')], bf: [...copies('mountain', 2), real('diamond_valley')] }), 'gray_ogre')).toEqual([]);
  });
});

describe('@engine The second and third batch in the duel flow', () => {
  const back = { active: 'o', phase: 'END', priorityWindow: false };
  const bolt = (iid = 'lightning_bolt') => ({ id: 'bolt', card: real(iid, 'o'), caster: 'o', targets: ['p'], xVal: 1 });

  it('asks which colors Dream Coat paints, until the player has enough', () => {
    const coat = real('dream_coat');
    start({ bf: [real('hill_giant', 'p', { enchantments: [{ ...coat, mod: coat.mod }] }), coat] });
    const asked = play('dream_coat');
    expect(ids(asked)).toEqual(['W', 'U', 'B', 'R', 'G']);
    expect(ids(choose('W'))).toEqual(['U', 'B', 'R', 'G', 'DONE']);
    expect(choose('DONE').waiting.kind).toBe('main');
  });

  it('offers the Runesword only in a fight', () => {
    expect(offer(start({ bf: [real('runesword'), real('hill_giant'), ...copies('swamp', 3)] }), 'runesword')).toEqual([]);
  });

  it("asks which land goes to Land's Edge, also when it is the opponent's", () => {
    const step = start({ hand: [real('mountain'), real('hill_giant')] }, { bf: [real('lands_edge', 'o')], life: 20 });
    expect(offer(step, 'lands_edge')).toHaveLength(1);
    const asked = play('lands_edge', { target: 'o' });
    expect([asked.waiting.title, ids(asked)]).toEqual(["Land's Edge: choose a card to discard", ['mountain']]);
    expect(choose('mountain').view.opponent.life).toBe(18);
  });

  it('never offers what only the opponent may use', () => {
    expect(offer(start({}, { bf: [real('knowledge_vault', 'o', { vaultIids: ['x'] }), real('sword_of_the_ages', 'o')] }), 'knowledge_vault')).toEqual([]);
  });

  it('lets North Star pay for a spell of any color, and only when it is needed', () => {
    const bf = [real('north_star'), ...copies('mountain', 8)];
    const step = start({ hand: [real('serra_angel'), real('hill_giant')], bf });
    expect([offer(step, 'serra_angel').length, offer(step, 'north_star').length]).toEqual([0, 1]);
    start({ hand: [real('serra_angel'), real('hill_giant')], bf: copies('mountain', 9), northStar: true });
    play('hill_giant');
    expect(host.current().p.northStar).toBe(true);
    expect(table(play('serra_angel').view)).toContain('serra_angel');
    expect(host.current().p.northStar).toBeFalsy();
  });

  it('turns a Lightning Bolt back with Reflecting Mirror, for exactly twice its mana value', () => {
    const p = n => ({ bf: [real('reflecting_mirror'), ...copies('mountain', n)], life: 20 });
    const o = { life: 20 };
    const at = { active: 'o', stack: [bolt()] };
    expect(offer(start(p(1), o, at), 'reflecting_mirror')).toEqual([]);
    expect(offer(start(p(2), o, at), 'reflecting_mirror')[0]).toMatchObject({ targets: ['lightning_bolt'] });
    const { view } = play('reflecting_mirror', { target: 'lightning_bolt' });
    expect([view.you.life, view.opponent.life]).toEqual([20, 17]);
  });

  it('asks for each creature that Sword of the Ages takes', () => {
    start({ bf: [real('sword_of_the_ages'), real('hill_giant'), real('gray_ogre'), real('grizzly_bears')] }, { life: 20 });
    expect(play('sword_of_the_ages', { target: 'o' }).waiting.title).toBe('Sword of the Ages: choose a creature to sacrifice (0 damage so far)');
    expect(choose('hill_giant').waiting.title).toContain('(3 damage so far)');
    choose('gray_ogre');
    const { view } = choose('done');
    expect([view.opponent.life, table(view)]).toEqual([15, ['grizzly_bears']]);
  });

  it('makes the land of an Equinox counter a Stone Rain', () => {
    const rain = { ...bolt('stone_rain'), targets: ['mountain'] };
    start({ hand: [real('equinox')], bf: [real('plains'), real('mountain'), ...copies('plains', 4)] });
    play('equinox', { target: 'plains' });
    const { bf } = host.current().p;
    const step = start({ bf: bf.map(c => ({ ...c, tapped: false })) }, {}, { active: 'o', stack: [rain] });
    expect(offer(step, 'plains')[0]).toMatchObject({ targets: ['stone_rain'] });
    expect(table(play('plains', { target: 'stone_rain' }).view)).toContain('mountain');
  });

  it('offers nothing of Arabian Nights beside City in a Bottle', () => {
    const hand = [real('kird_ape'), real('desert')];
    const step = start({ hand, bf: [real('city_in_a_bottle'), ...copies('mountain', 3)] });
    expect([offer(step, 'kird_ape'), offer(step, 'desert')]).toEqual([[], []]);
    expect(offer(start({ hand, bf: copies('mountain', 3) }), 'desert')).toHaveLength(1);
  });

  it('shows revealed hands and libraries, and nothing more', () => {
    const o = { hand: [real('serra_angel', 'o')], lib: [real('plains', 'o'), real('island', 'o')] };
    const plain = start({}, o).view;
    expect([plain.opponent.shown, plain.opponent.top, plain.you.top]).toEqual([[], null, null]);
    expect(start({ bf: [real('revelation')] }, o).view.opponent.shown.map(c => c.id)).toEqual(['serra_angel']);
    const dreams = start({ bf: [real('field_of_dreams')] }, o).view;
    expect([dreams.opponent.top.id, dreams.opponent.shown, Boolean(dreams.you.top)]).toEqual(['plains', [], true]);
    expect(start({}, { ...o, grounded: ['serra_angel'] }).view.opponent.shown).toHaveLength(1);
  });

  it('offers Nameless Race and Wood Elemental only when they would live', () => {
    const race = o => offer(start({ hand: [real('nameless_race')], bf: copies('swamp', 4) }, o), 'nameless_race').length;
    expect([race({ gy: [] }), race({ gy: [real('serra_angel', 'o')] })]).toEqual([0, 1]);
    const asked = play('nameless_race');
    expect([asked.waiting.title, ids(asked)]).toEqual(['Nameless Race: choose how much life to pay', ['0', '1']]);
    expect(choose('1').view.battlefield.find(c => c.iid === 'nameless_race')).toMatchObject({ power: 1, toughness: 1 });
  });

  it('asks the player what Eureka puts down, and lets the AI answer for itself', () => {
    start({ hand: [real('eureka'), real('craw_wurm')], bf: copies('forest', 4) }, { hand: [real('serra_angel', 'o')] });
    expect(play('eureka').waiting.title).toContain('choose a card to put');
    const { view } = choose('craw_wurm');
    expect(table(view)).toEqual(expect.arrayContaining(['craw_wurm', 'serra_angel']));
  });

  it("offers All Hallow's Eve at sorcery speed, and Backdraft after a sorcery has hurt", () => {
    expect(offer(start({ hand: [real('all_hallows_eve')], bf: copies('swamp', 4) }), 'all_hallows_eve')).toHaveLength(1);
    const hit = damage => start({ hand: [real('backdraft')], bf: copies('mountain', 2) }, { life: 20 }, { ...back, turnState: { ...host.current().turnState, sorceries: [{ iid: 'x', who: 'o', damage }] } });
    expect(offer(hit(6), 'backdraft')).toHaveLength(1);
    expect(play('backdraft').view.opponent.life).toBe(17);
  });

  it('lets legends of a kind band, and refuses others among them', () => {
    const bf = [real('unholy_citadel'), real('barktooth_warbeard'), real('jerrard_of_the_closed_fist'), real('hill_giant')];
    start({ bf }, { bf: [real('craw_wurm', 'o')] });
    act({ type: 'toCombat' });
    untilAsked();
    act({ type: 'attack', iids: ['barktooth_warbeard', 'jerrard_of_the_closed_fist', 'hill_giant'] });
    const { waiting } = untilAsked();
    expect(waiting).toEqual({ kind: 'band', attackers: ['barktooth_warbeard', 'jerrard_of_the_closed_fist', 'hill_giant'], banding: [],
      groups: [{ all: ['barktooth_warbeard', 'jerrard_of_the_closed_fist'], able: ['barktooth_warbeard'] }] });
    expect(() => act({ type: 'band', iids: ['barktooth_warbeard', 'hill_giant'] })).toThrow('A band is');
    act({ type: 'band', iids: ['barktooth_warbeard', 'jerrard_of_the_closed_fist'] });
    expect(new Set(host.current().p.bf.filter(c => c.bandId).map(c => c.iid))).toEqual(new Set(['barktooth_warbeard', 'jerrard_of_the_closed_fist']));
  });

  it('asks which creature Illusionary Mask hides, takes its price, and tells only its owner what it is', () => {
    const poor = start({ hand: [real('craw_wurm')], bf: [real('illusionary_mask'), ...copies('forest', 5)] });
    expect(offer(poor, 'illusionary_mask')).toEqual([]);
    const s = start({ hand: [real('craw_wurm'), real('serra_angel'), real('grizzly_bears')], bf: [real('illusionary_mask'), ...copies('forest', 6)] });
    expect(offer(s, 'illusionary_mask')).toHaveLength(1);
    const asked = play('illusionary_mask');
    expect([asked.waiting.title, ids(asked)]).toEqual(['Illusionary Mask: choose a creature to cast face down', ['craw_wurm', 'grizzly_bears']]);
    const { view } = choose('craw_wurm');
    const hidden = view.battlefield.find(c => c.iid === 'craw_wurm');
    expect(hidden).toMatchObject({ id: 'face_down', name: 'Face-Down Creature', power: 2, toughness: 2 });
    expect(hidden.hidden.id).toBe('craw_wurm');
    expect(view.battlefield.filter(c => c.land).every(c => c.tapped)).toBe(true);
    const theirs = start({}, { bf: [{ ...host.current().p.bf.find(c => c.masked), controller: 'o' }] }).view;
    expect(JSON.stringify(theirs)).not.toContain('Craw Wurm');
  });

  it("shows the opponent's hand for Word of Command, and lets the player aim", () => {
    const p = { hand: [real('word_of_command')], bf: copies('swamp', 2) };
    expect(offer(start(p), 'word_of_command')).toEqual([]);
    start(p, { life: 20, hand: [real('lightning_bolt', 'o'), real('serra_angel', 'o')], bf: [real('mountain', 'o'), real('hill_giant', 'o')] });
    const asked = play('word_of_command');
    expect(asked.waiting.options.map(o => [o.id, o.card?.id])).toEqual([['lightning_bolt', 'lightning_bolt'], ['serra_angel', 'serra_angel']]);
    const aim = choose('lightning_bolt');
    expect([aim.waiting.title, ids(aim).sort()]).toEqual(['Lightning Bolt: choose a target', ['hill_giant', 'o', 'p']]);
    expect(choose('hill_giant').view.opponent.graveyard.map(c => c.id).sort()).toEqual(['hill_giant', 'lightning_bolt']);
  });

  it('plays the game within the game of Shahrazad and comes back from it', () => {
    start({ hand: [real('shahrazad')], bf: copies('plains', 2), life: 15 }, { bf: [real('hill_giant', 'o')], life: 9 });
    act({ type: 'play', iid: 'shahrazad' });
    const events = [];
    const lines = [];
    let step;
    do { step = parse(flow.next()); events.push(...step.events); lines.push(...step.log); } while (!step.waiting);
    expect(events.filter(e => e.type === 'subgame')).toEqual([{ type: 'subgame' }]);
    expect(events.map(e => e.type)).not.toContain('leave');
    expect(lines.map(l => l.text)).toContain('A subgame begins.');
    expect([step.view.you.life, step.view.opponent.life, table(step.view).includes('hill_giant')]).toEqual([20, 20, false]);
    expect(step.view.rule.name).toBe('Subgame');
    // The opponent has no cards left there.
    const inner = host.current();
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { active: 'p', phase: 'MAIN_1', p: { ...inner.p, hand: [real('lightning_bolt')], bf: [real('mountain')] }, o: { ...inner.o, life: 3 } } });
    untilAsked();
    act({ type: 'play', iid: 'lightning_bolt', target: 'o' });
    const after = [];
    do { step = parse(flow.next()); after.push(...step.events); } while (!step.waiting);
    expect(after.find(e => e.type === 'subgame')).toEqual({ type: 'subgame', winner: 'p' });
    expect(after.find(e => e.type === 'life' && e.now === 4)).toMatchObject({ who: 'o', was: 9 });
    expect([step.view.you.life, step.view.opponent.life, step.view.winner, step.view.rule]).toEqual([15, 4, null, null]);
    expect(table(step.view)).toContain('hill_giant');
  });

  it('reports a duel that nobody wins', () => {
    position({ bf: [real('divine_intervention', 'p', { counters: { INTERVENTION: 1 } })] }, {}, { active: 'o', phase: 'END' });
    let step;
    const lines = [];
    do {
      step = parse(flow.next());
      lines.push(...step.log.map(l => l.text));
      if (step.waiting && step.waiting.kind !== 'over') {
        const { kind, options } = step.waiting;
        lines.push(...act(kind === 'choice' ? { type: 'choose', id: options[0].id } : { type: 'pass' }).log.map(l => l.text));
      }
    } while (step.waiting?.kind !== 'over');
    expect(step.view.winner).toBe('draw');
    expect(lines).toContain('The duel is a draw.');
  });
});

describe('@engine Prices of Tempest abilities in the duel flow', () => {
  it('asks what to give up, and offers an ability only if its price can be paid', () => {
    const lions = { bf: [real('goblin_bombardment'), real('tooth_and_claw'), real('hill_giant')] };
    expect(offer(start(lions), 'tooth_and_claw')).toEqual([]);
    expect(offer(start(lions), 'goblin_bombardment')).toHaveLength(1);
    start({ bf: [...lions.bf, real('air_elemental'), real('giant_spider')] });
    expect([ids(play('tooth_and_claw')), ids(choose('hill_giant'))]).toEqual([['hill_giant', 'air_elemental', 'giant_spider'], ['air_elemental', 'giant_spider']]);
    choose('air_elemental');
    expect(host.current().p.bf.map(c => c.name)).toEqual(['Goblin Bombardment', 'Tooth and Claw', 'Giant Spider', 'Carnivore']);
    const assault = { hand: [real('shock'), real('forest'), real('mountain')], bf: [real('seismic_assault')] };
    start(assault);
    const asked = play('seismic_assault', { target: 'o' });
    expect([asked.waiting.title, ids(asked)]).toEqual(['Seismic Assault: choose a card to discard', ['forest', 'mountain']]);
    expect(offer(start({ ...assault, hand: [real('shock')] }), 'seismic_assault')).toEqual([]);
  });

  it('asks for the life of Hatred, and for the target of a trigger', () => {
    const hatred = { hand: [real('hatred')], bf: [real('hill_giant'), ...copies('mox_jet', 5)], life: 8 };
    expect(offer(start(hatred), 'hatred')[0]).toMatchObject({ maxX: 7, targets: ['hill_giant'] });
    play('hatred', { target: 'hill_giant', x: 5 });
    expect([host.current().p.life, host.current().p.hand]).toEqual([3, []]);
    expect(offer(start({ ...hatred, life: 1 }), 'hatred')).toEqual([]);
    start({ hand: [real('gravedigger')], bf: copies('mox_jet', 4), gy: [real('shock'), real('grizzly_bears'), real('craw_wurm')] });
    const step = play('gravedigger');
    expect([step.waiting.title, ids(step)]).toEqual(['Gravedigger: choose a creature card to return to your hand', ['grizzly_bears', 'craw_wurm', 'NONE']]);
    choose('craw_wurm');
    expect(host.current().p.hand.map(c => c.id)).toEqual(['craw_wurm']);
  });

  it('offers abilities for a fight only on those who are in it', () => {
    const fight = id => start({ bf: [real('rabid_rats'), real('knight_of_dusk', 'p', { attacking: true, tapped: true }), ...copies('mox_jet', 2)] },
      { bf: [real('grizzly_bears', 'o', { blocking: true }), real('hill_giant', 'o')] },
      { phase: 'COMBAT_AFTER_BLOCKERS', priorityWindow: true, attackers: ['knight_of_dusk'], blockers: { grizzly_bears: 'knight_of_dusk' } });
    expect(['rabid_rats', 'knight_of_dusk'].map(id => offer(fight(id), id)[0]?.targets)).toEqual([['grizzly_bears'], ['grizzly_bears']]);
  });
});

describe('@engine Buyback in the duel flow', () => {
  const hand = (...list) => list.map(id => real(id));
  const title = step => step.waiting.title;

  it('asks whether to pay for it, and doesn\'t ask if that is out of reach', () => {
    start({ hand: hand('whispers_of_the_muse'), bf: copies('island', 6) });
    expect([title(play('whispers_of_the_muse')), ids(untilAsked())]).toEqual(['Whispers of the Muse: you may pay the buyback cost', ['pay', 'no']]);
    choose('pay');
    expect([host.current().p.hand.length, host.current().p.bf.every(c => c.tapped)]).toEqual([2, true]);
    start({ hand: hand('whispers_of_the_muse'), bf: copies('island', 5) });
    play('whispers_of_the_muse');
    expect(host.current().p.hand.map(c => c.id)).not.toContain('whispers_of_the_muse');
  });

  it('asks which land or which cards to give up for it', () => {
    start({ hand: hand('pegasus_stampede'), bf: [...copies('plains', 2), real('forest')] });
    play('pegasus_stampede');
    expect(ids(choose('pay'))).toEqual(['p-plains0', 'p-plains1', 'forest']);
    choose('p-plains0');
    expect([host.current().p.hand.map(c => c.id), host.current().p.bf.length]).toEqual([['pegasus_stampede'], 3]);
  });
});

it('@engine asks the player what the white cards of Tempest need to know', () => {
  const title = step => step.waiting.title;
  const hand = (...list) => list.map(id => real(id));
  const jewels = copies('mox_pearl', 4);
  start({ hand: hand('scapegoat'), bf: [real('hill_giant'), real('grizzly_bears'), real('craw_wurm'), ...jewels] });
  expect(title(play('scapegoat', { target: 'hill_giant' }))).toBe('Scapegoat: choose a creature to sacrifice');
  const more = choose('craw_wurm');
  expect([title(more), ids(more)]).toEqual(['Scapegoat: choose another target creature', ['done', 'grizzly_bears']]);
  choose('grizzly_bears');
  expect(host.current().p.hand.map(c => c.id).sort()).toEqual(['grizzly_bears', 'hill_giant']);

  start({ hand: hand('kor_chant'), bf: [real('hill_giant'), ...jewels] }, { bf: [real('craw_wurm', 'o'), real('scathe_zombies', 'o')] });
  expect(ids(play('kor_chant', { target: 'hill_giant' }))).toEqual(['craw_wurm', 'scathe_zombies']);
  expect(title(choose('craw_wurm'))).toBe('Kor Chant: choose a source to redirect the damage of');
  choose('scathe_zombies');

  start({ hand: hand('samite_blessing'), bf: [real('hill_giant'), ...jewels] });
  expect(offer(play('samite_blessing', { target: 'hill_giant' }), 'hill_giant').some(a => a.targets?.includes('hill_giant'))).toBe(true);

  start({ hand: hand('forest', 'shock'), bf: [real('penance')] }, { bf: [real('hill_giant', 'o'), real('scathe_zombies', 'o')] });
  const penance = play('penance');
  expect([title(penance), ids(penance)]).toEqual(['Penance: choose a card to put on top of your library', ['forest', 'shock']]);
  expect([title(choose('shock')), host.current().p.lib[0].id]).toEqual(['Penance: choose a source to prevent the damage of', 'shock']);
  choose('hill_giant');

  // "Target opponent" doesn't offer the player.
  expect(offer(start({ bf: [real('oracle_en_vec')] }, { bf: [real('hill_giant', 'o')] }), 'oracle_en_vec')[0].targets).toEqual(['o']);
});

it('@engine asks which land to sacrifice for Exalted Dragon, and shows the whole library for a search', () => {
  const lands = ['plains', 'forest', 'island'].map(id => real(id));
  const attack = () => { act({ type: 'toCombat' }); untilAsked(); act({ type: 'attack', iids: ['exalted_dragon'] }); return untilAsked(); };
  start({ bf: [real('exalted_dragon'), ...lands] });
  const asked = attack();
  expect([asked.waiting.title, asked.waiting.options.map(o => o.id)]).toEqual(['Exalted Dragon: choose a land to sacrifice', ['plains', 'forest', 'island', 'cancel']]);
  expect(choose('cancel').waiting.kind).toBe('attack');
  act({ type: 'attack', iids: ['exalted_dragon'] });
  untilAsked();
  choose('forest');
  expect([host.current().o.life, host.current().p.gy.map(c => c.id)]).toEqual([15, ['forest']]);

  const lib = [real('mountain', 'p', { iid: 'm1' }), real('mountain', 'p', { iid: 'm2' }), real('hill_giant')];
  start({ hand: [real('rampant_growth')], bf: copies('forest', 2), lib });
  const search = play('rampant_growth');
  expect([search.waiting.title, ids(search), search.waiting.others.map(c => c.iid)]).toEqual(['Rampant Growth: choose a basic land card', ['m1', 'm2'], ['hill_giant']]);
  choose('m1');
  expect(host.current().p.bf.map(c => c.id)).toContain('mountain');

  // Two of the same kind are two choices.
  start({ hand: [real('harrow')], bf: copies('forest', 3), lib });
  play('harrow');
  expect(choose('p-forest0').waiting.title).toBe('Harrow: choose a basic land card (1 of 2)');
  expect(choose('m1').waiting).toMatchObject({ title: 'Harrow: choose a basic land card (2 of 2)', options: [{ id: 'm2' }, { label: 'Done' }] });
  choose('m2');
  expect(host.current().p.bf.filter(c => c.id === 'mountain')).toHaveLength(2);
});

it('@engine shows which of two attackers of the same name hit the player, and the cards that were milled', () => {
  const bears = copies('grizzly_bears', 2).map(c => ({ ...c, attacking: true, tapped: true }));
  const fight = { phase: 'COMBAT_AFTER_BLOCKERS', attackers: bears.map(c => c.iid), blockers: { wall_of_wood: bears[0].iid } };
  position({ bf: bears }, { bf: [real('wall_of_wood', 'o', { blocking: bears[0].iid })] }, fight);
  const events = [];
  for (let step = {}; !step.waiting; events.push(...step.events)) step = parse(flow.next());
  expect(events.filter(e => e.type === 'hit' && e.source.startsWith('p-')).map(e => [e.source, e.target]).sort()).toEqual([['p-grizzly_bears0', 'wall_of_wood'], ['p-grizzly_bears1', 'o']]);

  start({ bf: [real('altar_of_dementia'), real('hill_giant')] });
  act({ type: 'play', iid: 'altar_of_dementia', target: 'o' });
  untilAsked();
  act({ type: 'choose', id: 'hill_giant' });
  let mill;
  for (let step = {}; !step.waiting; mill ??= step.events.find(e => e.type === 'mill')) step = parse(flow.next());
  expect(mill).toMatchObject({ who: 'o', to: 'gy', cards: [{}, {}, {}] });
});

it('@engine stops in each step with auto-pass off, until the player passes the turn', () => {
  start({ bf: copies('mountain', 2) });
  act({ type: 'endTurn', everyStep: true });
  const where = () => [host.current().active, host.current().phase, untilAsked().waiting.kind];
  const at = [];
  for (let i = 0; i < 3; i++) { untilAsked(); at.push(where()); act({ type: 'pass' }); }
  expect(at).toEqual([['o', 'UPKEEP', 'reply'], ['o', 'DRAW', 'reply'], ['o', 'MAIN_1', 'reply']]);
  untilAsked();
  act({ type: 'passTurn' });
  untilAsked();
  expect(where()).toEqual(['p', 'UPKEEP', 'reply']);
});

it('@engine asks the player what the blue cards of Tempest need to know', () => {
  const title = step => step.waiting.title;
  const hand = (...list) => list.map(id => real(id));
  const jewels = copies('mox_sapphire', 6);
  start({ hand: hand('aether_tide', 'hill_giant', 'grizzly_bears', 'craw_wurm'), bf: jewels }, { bf: [real('serra_angel', 'o'), real('air_elemental', 'o')] });
  const tide = [play('aether_tide', { target: 'serra_angel', x: 2 })];
  tide.push(choose('hill_giant'));
  tide.push(choose('craw_wurm'));
  expect(tide.map(title)).toEqual(['Aether Tide: choose a creature card to discard (2 to go)', 'Aether Tide: choose a creature card to discard (1 to go)', 'Aether Tide: choose another target creature (1 to go)']);
  choose('air_elemental');
  expect([host.current().o.bf.length, host.current().p.hand.map(c => c.id)]).toEqual([0, ['grizzly_bears']]);

  // Mask of the Mimic sacrifices a creature, and Tradewind Rider taps two.
  start({ hand: hand('mask_of_the_mimic'), bf: [real('grizzly_bears'), ...jewels], lib: hand('craw_wurm', 'forest') }, { bf: [real('craw_wurm', 'o', { iid: 'foe' })] });
  const mask = play('mask_of_the_mimic', { target: 'foe' });
  expect([title(mask), ids(mask)]).toEqual(['Mask of the Mimic: choose a creature to sacrifice', ['grizzly_bears']]);
  const copy = choose('grizzly_bears');
  expect([title(copy), ids(copy)]).toEqual(['Mask of the Mimic: choose a Craw Wurm', expect.arrayContaining(['craw_wurm'])]);
  choose('craw_wurm');
  start({ bf: [real('tradewind_rider'), real('grizzly_bears'), real('hill_giant'), real('craw_wurm')] }, { bf: [real('forest', 'o')] });
  const rider = play('tradewind_rider', { target: 'forest' });
  expect([title(rider), ids(rider)]).toEqual([expect.stringMatching(/^Tradewind Rider: choose .*tap/), ['grizzly_bears', 'hill_giant', 'craw_wurm']]);
  choose('grizzly_bears');
  choose('craw_wurm');
  expect([host.current().o.bf.length, host.current().p.bf.find(c => c.id === 'hill_giant').tapped]).toEqual([0, false]);

  // What can be aimed at what: a spell that targets only a player, and one that targets only the Wyvern.
  const facing = target => ({ stack: [{ id: 's1', card: real('lightning_bolt', 'o'), caster: 'o', targets: [target], xVal: 1 }], priorityWindow: true });
  const reply = target => start({ hand: hand('rebound'), bf: [real('silver_wyvern'), ...jewels] }, {}, facing(target));
  expect(['p', 'silver_wyvern'].map(t => ['rebound', 'silver_wyvern'].map(id => offer(reply(t), id).length))).toEqual([[1, 0], [0, 1]]);

  // Only the controller of the cursed creature may sacrifice for it, and only the Aura's returns it.
  const curse = (who, host) => start({ bf: [...(who === 'p' ? [] : [real('volraths_curse', 'p', { enchantedIid: host })]), real('hill_giant', 'p', who === 'p' ? { enchantments: [{ iid: 'volraths_curse', name: "Volrath's Curse", controller: 'o', mod: { curse: true } }] } : {}), ...jewels] },
    { bf: [...(who === 'p' ? [real('volraths_curse', 'o')] : []), real('craw_wurm', 'o', who === 'o' ? { enchantments: [{ iid: 'volraths_curse', name: "Volrath's Curse", controller: 'p', mod: { curse: true } }] } : {})] });
  expect(offer(curse('p', 'hill_giant'), 'volraths_curse')).toHaveLength(1);
  expect(title(play('volraths_curse'))).toBe("Volrath's Curse: choose a permanent to sacrifice");
  choose('p-mox_sapphire5');
  expect(host.current().p.gy.map(c => c.id)).toContain('mox_sapphire');
  expect(offer(curse('o', 'craw_wurm'), 'volraths_curse')).toHaveLength(1);
  play('volraths_curse');
  expect(host.current().p.hand.map(c => c.id)).toEqual(['volraths_curse']);

  // Propaganda: how many can attack, and the price.
  start({ bf: [real('hill_giant'), real('grizzly_bears'), ...copies('forest', 3)] }, { bf: [real('propaganda', 'o')] });
  act({ type: 'toCombat' });
  expect(untilAsked().waiting).toMatchObject({ kind: 'attack', most: 1, price: '2' });
});

it('@engine asks the player what the black cards of Tempest need to know', () => {
  const title = step => step.waiting.title;
  const hand = (...list) => list.map(id => real(id));
  const jewels = copies('mox_jet', 6);
  // Abandon Hope: X cards of the player's, then X of the opponent's.
  let now = start({ hand: hand('abandon_hope', 'shock', 'leap', 'terror'), bf: jewels }, { hand: [real('hill_giant', 'o'), real('forest', 'o')] });
  expect(offer(now, 'abandon_hope')[0]?.maxX).toBe(2);
  const hope = [play('abandon_hope', { target: 'o', x: 2 })];
  hope.push(choose('shock'), choose('leap'));
  expect(hope.map(title)).toEqual(['Abandon Hope: choose a card to discard (2 to go)', 'Abandon Hope: choose a card to discard (1 to go)', 'Abandon Hope: choose a card to discard (2 to go)']);
  choose('hill_giant');
  expect([host.current().o.hand.length, host.current().p.hand.map(c => c.id)]).toEqual([0, ['terror']]);

  // Both targets of Cannibalize have the same controller. Death's Duet takes cards.
  now = start({ hand: hand('cannibalize', 'deaths_duet'), bf: [real('savannah_lions'), ...jewels], gy: hand('craw_wurm', 'hill_giant') }, { bf: [real('serra_angel', 'o'), real('air_elemental', 'o')] });
  expect(offer(now, 'cannibalize')[0].targets).toEqual(['serra_angel', 'air_elemental']);
  const eaten = play('cannibalize', { target: 'serra_angel' });
  expect([title(eaten), ids(eaten)]).toEqual(['Cannibalize: choose another target creature (1 to go)', ['air_elemental']]);
  expect(title(choose('air_elemental'))).toBe('Cannibalize: choose the creature to exile. The other one gets two +1/+1 counters');
  choose('serra_angel');
  expect(title(play('deaths_duet', { target: 'craw_wurm' }))).toBe("Death's Duet: choose another target creature card (1 to go)");
  choose('hill_giant');

  // Plaguebearer offers only what the mana is enough for. Carrionette is used from the graveyard, and lies beside the hand.
  now = start({ bf: [real('plaguebearer'), ...copies('mox_jet', 5)], gy: hand('carrionette') }, { bf: [real('grizzly_bears', 'o'), real('hill_giant', 'o')] });
  expect(offer(now, 'plaguebearer')[0].targets).toEqual(['grizzly_bears']);
  expect(offer(now, 'carrionette')[0].targets).toEqual(['grizzly_bears', 'hill_giant', 'plaguebearer']);
  play('carrionette', { target: 'hill_giant' });
  expect([host.current().o.exile.at(-1).iid, host.current().p.exile.at(-1).iid]).toEqual(['hill_giant', 'carrionette']);
  now = start({ bf: [real('carrionette'), ...jewels] }, { bf: [real('hill_giant', 'o')] });
  expect(offer(now, 'carrionette')).toHaveLength(0);

  // Necrologia: the duel stops in the player's own end step for it.
  now = start({ hand: hand('necrologia'), bf: jewels });
  expect(offer(now, 'necrologia')).toHaveLength(0);
  act({ type: 'endTurn' });
  now = untilAsked();
  expect([host.current().phase, offer(now, 'necrologia').length]).toEqual(['END', 1]);
});

it('@engine asks the player what the red cards of Tempest need to know', () => {
  const title = step => step.waiting.title;
  const hand = (...list) => list.map(id => real(id));
  const jewels = copies('mox_ruby', 7);
  // Rolling Thunder: an amount for each target, until all of it is divided.
  start({ hand: hand('rolling_thunder'), bf: jewels }, { bf: [real('hill_giant', 'o'), real('savannah_lions', 'o')] });
  const first = play('rolling_thunder', { target: 'hill_giant', x: 5 });
  expect([title(first), ids(first)]).toEqual(['Rolling Thunder: choose how much damage is dealt to Hill Giant', ['1', '2', '3', '4', '5']]);
  const second = choose('3');
  expect([title(second), ids(second).sort()]).toEqual(['Rolling Thunder: choose another target (2 damage to go)', ['o', 'p', 'savannah_lions']]);
  expect(title(choose('savannah_lions'))).toBe('Rolling Thunder: choose how much damage is dealt to Savannah Lions');
  choose('1');
  choose('o');
  expect([host.current().o.bf.length, host.current().o.life]).toEqual([0, 19]);

  // Deadshot: each target has its own prompt. Scorched Earth: a land card for each target.
  let now = start({ hand: hand('deadshot', 'scorched_earth', 'forest', 'swamp'), bf: [real('craw_wurm'), ...jewels] }, { bf: [real('air_elemental', 'o'), real('island', 'o'), real('plains', 'o')] });
  expect(offer(now, 'deadshot')[0].ask).toBe('Choose the creature to tap');
  expect(title(play('deadshot', { target: 'craw_wurm' }))).toBe('Deadshot: choose the creature it deals damage to');
  now = choose('air_elemental');
  expect(offer(now, 'scorched_earth')[0]).toMatchObject({ targets: ['island', 'plains'], maxX: 2 });
  const scorched = [play('scorched_earth', { target: 'island', x: 2 })];
  scorched.push(choose('forest'), choose('swamp'));
  expect(scorched.map(title)).toEqual(['Scorched Earth: choose a land card to discard (2 to go)', 'Scorched Earth: choose a land card to discard (1 to go)', 'Scorched Earth: choose another target land (1 to go)']);
  choose('plains');
  expect(host.current().o.bf.length).toBe(0);

  // Shard Phoenix: in the graveyard only the ability that returns it, and that only in the player's upkeep.
  expect(offer(start({ bf: jewels, gy: hand('shard_phoenix') }), 'shard_phoenix')).toHaveLength(0);
  expect(offer(start({ bf: [real('shard_phoenix')], gy: [] }), 'shard_phoenix')).toHaveLength(1);

  // Mogg Flunkies: only with somebody else, and not at all if there is nobody.
  start({ bf: [real('mogg_flunkies'), real('grizzly_bears')] });
  act({ type: 'toCombat' });
  expect(untilAsked().waiting).toMatchObject({ kind: 'attack', attackers: ['mogg_flunkies', 'grizzly_bears'], notAlone: ['mogg_flunkies'] });
  expect(() => act({ type: 'attack', iids: ['mogg_flunkies'] })).toThrow("can't attack alone");
  expect(start({ bf: [real('mogg_flunkies')] }).waiting.canAttack).toBe(false);
});

it('@engine shows each coin flip: one throw for each round of Mana Clash', () => {
  start({ hand: [real('mana_clash')], bf: copies('mox_ruby', 4) });
  act({ type: 'play', iid: 'mana_clash', target: 'o' });
  const thrown = [];
  for (let i = 0; i < 20 && !thrown.length; i++) {
    const step = parse(flow.next());
    thrown.push(...step.events.filter(e => e.type === 'coins').map(e => e.coins));
    if (step.waiting && !thrown.length) act({ type: 'pass' });
  }
  const last = thrown.pop();
  expect(last.map(c => [c.who, c.label])).toEqual([['p', 'Heads'], ['o', 'Heads']]);
  for (const coins of thrown) expect([coins.length, coins.some(c => c.label === 'Tails')]).toEqual([2, true]);
  const lost = who => thrown.flat().filter(c => c.who === who && !c.won).length;
  expect(['p', 'o'].map(who => host.current()[who].life)).toEqual([20 - lost('p'), 20 - lost('o')]);
});
