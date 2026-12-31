/**
 * @module-tag engine
 */
// Spectral Chaos in the Godot duel: what the player is offered.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getCardById } from '../../data/cards.js';
import { CARD_DB_SPECTRAL_CHAOS } from '../../data/cardsSpectralChaos.js';
import { unsupportedCards } from '../cardSupport.js';
import { changedForGood, landColors } from '../../engine/DuelCore.js';
import { createDuelFlow } from '../duelFlow.js';
import { createDuelHost } from '../duelHost.js';
import { deckFaces, duelView } from '../duelView.js';
import { SET_CHOICES } from '../rules.js';

let host;
let flow;
const real = (id, controller, n) => ({
  ...getCardById(id), iid: `${controller}-${id}${n || ''}`, controller, tapped: false, summoningSick: false, damage: 0, counters: {}, enchantments: [], eotBuffs: [],
});
const cards = (ids, w) => ids.map((id, i) => real(id, w, ids.indexOf(id) === i ? 0 : i));
const act = action => JSON.parse(flow.act(JSON.stringify(action)));
function untilAsked() {
  for (;;) {
    const step = JSON.parse(flow.next());
    if (step.waiting) return step.waiting;
  }
}
function start({ p = {}, o = {}, ...rest }) {
  const s = host.current();
  const side = (w, { bf = [], hand = [], ...more }) => ({ ...s[w], bf: cards(bf, w), hand: cards(hand, w), gy: [], life: 20, ...more });
  host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'MAIN_1', active: 'p', landsPlayed: 0, ...rest, p: side('p', p), o: side('o', o) } });
  return untilAsked();
}
const offered = asked => (asked.playable ?? []).map(c => c.iid.slice(2)).sort();
const targetsOf = (asked, id) => asked.playable.find(c => c.iid === `p-${id}`)?.targets?.slice().sort();
const play = (id, more) => { act({ type: 'play', iid: `p-${id}`, ...more }); return untilAsked(); };
const now = () => host.current();

beforeEach(() => {
  host = createDuelHost();
  flow = createDuelFlow(host);
  flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE' }));
  untilAsked();
  act({ type: 'keep' });
});
afterEach(() => host.end());

describe('@engine Spectral Chaos in the duel', () => {
  it('has every card, and a journey can start with it', () => {
    expect(unsupportedCards(CARD_DB_SPECTRAL_CHAOS, false)).toEqual([]);
    expect(SET_CHOICES.map(s => s.id ?? s.value)).toEqual(['CLASSIC', 'SPECTRAL_CHAOS']);
  });

  const choose = label => { const asked = act({ type: 'choose', id: label }); void asked; return untilAsked(); };
  const mine = id => now().p.bf.find(c => c.id === id);

  it('Page\'s Lace and Page\'s Ward ask for a color', () => {
    start({ p: { bf: ['plains', 'grizzly_bears'], hand: ['pages_lace'] } });
    expect(play('pages_lace', { target: 'p-grizzly_bears' }).options.map(o => o.id)).toEqual(['W', 'U', 'B', 'R', 'G', 'cancel']);
    choose('B');
    expect(mine('grizzly_bears').color).toBe('B');
    start({ p: { bf: ['plains', 'plains', 'grizzly_bears'], hand: ['pages_ward'] } });
    expect(play('pages_ward', { target: 'p-grizzly_bears' }).options).toHaveLength(5);
    choose('R');
    expect(mine('grizzly_bears').enchantments[0].mod.protection).toEqual(['R']);
  });

  it('Arizona Phoenix: offered with a creature card in the graveyard, and asks which one', () => {
    const p = { bf: Array(6).fill('plains'), hand: ['arizona_phoenix'] };
    expect(offered(start({ p }))).toEqual([]);
    start({ p: { ...p, gy: cards(['grizzly_bears', 'craw_wurm', 'terror'], 'p') } });
    expect(play('arizona_phoenix').options.map(o => o.id)).toEqual(['p-grizzly_bears', 'p-craw_wurm', 'cancel']);
    choose('p-craw_wurm');
    expect([mine('arizona_phoenix').power, now().p.exile.map(c => c.id)]).toEqual([6, ['craw_wurm']]);
  });

  it('Stream of Healing: X isn\'t asked for, and has to be paid', () => {
    const bf = ['grizzly_bears', 'hill_giant', 'plains', 'plains'];
    expect(offered(start({ p: { bf, hand: ['stream_of_healing'] } }))).toEqual([]);
    const asked = start({ p: { bf: [...bf, 'plains'], hand: ['stream_of_healing'] } });
    expect(asked.playable.find(c => c.iid === 'p-stream_of_healing').maxX ?? null).toBe(null);
    play('stream_of_healing');
    expect(mine('hill_giant').eotBuffs).toEqual([{ power: 0, toughness: 3 }]);
    expect(now().p.bf.filter(c => c.id === 'plains').every(c => c.tapped)).toBe(true);
  });

  it('Oasis: its land pays for {G} and {W} at once', () => {
    start({ p: { bf: ['plains', 'swamp'], hand: ['oasis_spectral', 'golden_fleece'] } });
    play('oasis_spectral', { target: 'p-swamp' });
    expect(offered(start({ p: { bf: ['swamp'], hand: ['golden_fleece'] } }))).toEqual([]);
    start({ p: { bf: ['plains', 'swamp', 'grizzly_bears'], hand: ['oasis_spectral', 'golden_fleece'] } });
    expect(offered(play('oasis_spectral', { target: 'p-swamp' }))).toContain('golden_fleece');
  });

  it('Medical Training: asks for X, up to the green mana there is', () => {
    start({ p: { bf: ['plains', 'plains', 'forest', 'forest', 'forest', 'grizzly_bears'], hand: ['medical_training'] } });
    const asked = play('medical_training', { target: 'p-grizzly_bears' });
    expect(asked.playable.find(c => c.iid === 'p-grizzly_bears')).toMatchObject({ maxX: 3 });
    play('grizzly_bears', { target: 'p', x: 2 });
    expect(now().p.damageShield).toBe(2);
  });

  it('Medical Training on a creature with an ability of its own: first which one, then X', () => {
    const forests = ['forest', 'forest'];
    start({ p: { bf: ['plains', 'plains', ...forests, 'prodigal_sorcerer'], hand: ['medical_training'] } });
    play('medical_training', { target: 'p-prodigal_sorcerer' });
    const asked = play('prodigal_sorcerer', { target: 'p' });
    expect(asked.options).toHaveLength(3);
    expect(choose(asked.options[1].id).options.map(o => o.id)).toEqual(['1', '2', 'cancel']);
    choose('2');
    expect([now().p.damageShield, now().p.life]).toEqual([2, 20]);
  });

  it('Tadpole shows both sides, and turning over is an event', () => {
    const bf = start({ p: { bf: ['tadpole'] } });
    expect(offered(bf)).toContain('tadpole');
    const mineNow = duelView(now()).battlefield[0];
    expect([mineNow.id, mineNow.other]).toEqual(['tadpole', expect.objectContaining({ id: 'giant_frog', name: 'Giant Frog', strength: '1/1' })]);
    act({ type: 'play', iid: 'p-tadpole' });
    const events = [];
    for (;;) { const step = JSON.parse(flow.next()); events.push(...step.events); if (step.waiting) break; }
    expect(events.find(e => e.type === 'transform')).toMatchObject({ iid: 'p-tadpole', card: { id: 'giant_frog', name: 'Giant Frog', other: { id: 'tadpole', name: 'Tadpole' } } });
    expect(deckFaces([['tadpole']]).map(c => c.id)).toEqual(['tadpole', 'giant_frog']);
  });

  it('Color Hack asks for the word, if there are several, and for the new one', () => {
    start({ p: { bf: ['island'], hand: ['color_hack'] }, o: { bf: ['northern_paladin', 'grizzly_bears'] } });
    expect(play('color_hack', { target: 'o-northern_paladin' }).options.map(o => o.id)).toEqual(['U', 'B', 'R', 'G', 'cancel']);
    choose('G');
    expect(now().o.bf[0].activated.cost).toMatch(/^G/);
    start({ p: { bf: ['island'], hand: ['color_hack'] }, o: { bf: ['mesa'] } });
    expect(play('color_hack', { target: 'o-mesa' }).options.map(o => o.id)).toEqual(['type:Mountain', 'type:Plains', 'cancel']);
    expect(choose('type:Plains').options.map(o => o.id)).toEqual(['Island', 'Swamp', 'Mountain', 'Forest', 'cancel']);
    choose('Forest');
    expect(now().o.bf[0]).toMatchObject({ subtype: 'Mountain Forest', produces: ['R', 'G'] });
  });

  it('Magic Marker offers what the counters allow', () => {
    start({ p: { bf: ['island'], hand: ['magic_marker'] }, o: { bf: ['grizzly_bears', 'hill_giant'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { o: { ...now().o, bf: now().o.bf.map(c => (c.id === 'grizzly_bears' ? { ...c, counters: { P1P1: 1 } } : c)) } } });
    const asked = untilAsked();
    expect(targetsOf(asked, 'magic_marker')).toEqual(['o-grizzly_bears']);
    expect(play('magic_marker', { target: 'o-grizzly_bears' }).options.map(o => o.label)).toEqual(['Remove 1 +1/+1 counter', 'Add 1 +1/+1 counter', 'Add 2 +1/+1 counters', 'Never mind']);
    choose('P1P1-1');
    expect(now().o.bf[0].counters.P1P1).toBe(0);
  });

  it('Urza\'s Spectral Shift asks for each mana', () => {
    start({ p: { bf: ['island', 'island', 'island'], hand: ['urzas_spectral_shift'] } });
    expect(play('urzas_spectral_shift', { x: 2 }).options.map(o => o.id)).toEqual(['W', 'U', 'B', 'R', 'G', 'C']);
    choose('R');
    choose('C');
    expect([now().p.mana.R, now().p.mana.C]).toEqual([1, 1]);
  });

  it('Copy Enchantment asks where the Aura goes', () => {
    start({ p: { bf: ['island', 'island', 'island', 'grizzly_bears'], hand: ['copy_enchantment'] }, o: { bf: ['crusade', 'savannah_lions'] } });
    play('copy_enchantment', { target: 'o-crusade' });
    expect(now().p.bf.map(c => c.name)).toContain('Crusade');
  });

  it('a chaotic land is played like any other', () => {
    start({ p: { hand: ['fen'] } });
    expect(act({ type: 'play', iid: 'p-fen' }).events.find(e => e.card?.id === 'fen').type).toBe('land');
  });

  it('Sayers\' Influence asks which card stays, and Dolphin King helps to pay', () => {
    start({ p: { bf: ['island', 'island'], hand: ['sayers_influence'] } });
    const top = now().o.lib.slice(0, 5).map(c => c.iid);
    expect(play('sayers_influence', { target: 'o' }).options.map(o => o.id)).toEqual(top);
    choose(top[2]);
    expect([now().o.lib[0].iid, now().o.gy.length]).toEqual([top[2], 4]);
    expect(offered(start({ p: { bf: ['dolphin_king', 'white_dolphin', 'island', 'island'], hand: ['air_elemental'] } }))).toContain('air_elemental');
  });

  it('a second Fen stays in the hand', () => {
    expect(offered(start({ p: { bf: ['fen'], hand: ['fen'] } }))).toEqual([]);
    expect(offered(start({ p: { bf: ['fen'], hand: ['bog'] } }))).toContain('bog');
  });

  it('Rapid Flight: offered when the opponent attacks', () => {
    const bf = ['island', 'grizzly_bears'];
    start({ phase: 'MAIN_1', active: 'o', p: { bf, hand: ['rapid_flight'] }, o: { bf: ['serra_angel'] } });
    for (let i = 0; i < 12 && now().phase !== 'COMBAT_AFTER_ATTACKERS'; i++) { act({ type: 'pass' }); untilAsked(); }
    expect(now().phase).toBe('COMBAT_AFTER_ATTACKERS');
    play('rapid_flight', { target: 'p-grizzly_bears' });
    expect(now().p.bf.find(c => c.id === 'grizzly_bears').enchantments.map(e => e.name)).toEqual(['Rapid Flight']);
  });

  it('Holy Water aims at chaotic permanents only', () => {
    const asked = start({ p: { bf: ['plains', 'plains', 'mesa'], hand: ['holy_water'] }, o: { bf: ['fen', 'swamp', 'night_walker'] } });
    expect(targetsOf(asked, 'holy_water')).toEqual(['o-fen', 'o-night_walker', 'p-mesa']);
  });

  it('Wildfire pays for more: Craw Wurm with five lands', () => {
    const bf = ['forest', 'forest', 'forest', 'forest', 'mountain'];
    const asked = start({ p: { bf: [...bf, 'forest'], hand: ['wildfire_spectral'] } });
    expect(offered(asked)).toContain('wildfire_spectral');
    play('wildfire_spectral', { target: 'p-forest' });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...now().p, bf: now().p.bf.filter(c => c.iid !== 'p-forest5').map(c => ({ ...c, tapped: false })), hand: cards(['craw_wurm'], 'p') } } });
    expect(offered(untilAsked())).toContain('craw_wurm');
  });

  it('Medusa: a creature says that it has defender permanently', () => {
    start({ p: { bf: ['medusa'] }, o: { bf: ['grizzly_bears'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { o: changedForGood(now(), 'o-grizzly_bears', { layer: 6, addKeywords: ['DEFENDER'] }).o } });
    expect(duelView(now()).battlefield.find(c => c.id === 'grizzly_bears')).toMatchObject({ gained: ['Defender'], mods: ['Permanent effect: defender'] });
  });

  it('Homesickness: a creature says what it has now, and attacks only where it is at home', () => {
    const attack = o => { start({ p: { bf: ['spider_monkey', 'homesickness'] }, o: { bf: o } }); act({ type: 'toCombat' }); untilAsked(); };
    attack(['forest']);
    expect(duelView(now()).battlefield.find(c => c.id === 'spider_monkey').text).toContain('(Foresthome instead of forestwalk.)');
    expect(now().phase).toBe('COMBAT_ATTACKERS');
    attack(['island']);
    expect(now().phase).not.toBe('COMBAT_ATTACKERS');
  });

  it('Night Walker is offered as an attacker only with a chaotic land across the table', () => {
    const attack = o => { start({ p: { bf: ['night_walker', 'fen'] }, o: { bf: o } }); act({ type: 'toCombat' }); return JSON.stringify(untilAsked()); };
    expect(attack(['bog'])).toContain('p-night_walker');
    expect(now().phase).toBe('COMBAT_ATTACKERS');
    attack(['swamp']);
    expect(now().phase).not.toBe('COMBAT_ATTACKERS');
  });

  it('Vile Incantation: offers only creatures whose cost can be paid, and takes that much mana', () => {
    const bf = n => ['vile_incantation', 'grizzly_bears', 'craw_wurm', 'llanowar_elves', ...Array(n).fill('swamp')];
    expect(offered(start({ p: { bf: bf(1), hand: [] } }))).not.toContain('vile_incantation');
    start({ p: { bf: bf(4) } });
    expect(play('vile_incantation').options.map(o => o.id)).toEqual(['p-grizzly_bears', 'p-llanowar_elves', 'cancel']);
    choose('p-grizzly_bears');
    expect([now().p.life, now().o.life, now().p.bf.filter(c => c.id === 'swamp' && !c.tapped).length]).toEqual([18, 18, 0]);
  });

  it('Goblin Foresters ask for the mana, and Blight for the next land', () => {
    start({ p: { bf: ['goblin_foresters', 'forest'] } });
    expect(play('goblin_foresters').options.map(o => o.id)).toEqual(['p-forest', 'cancel']);
    expect(choose('p-forest').options.map(o => o.id)).toEqual(['BB', 'BR', 'RR', 'cancel']);
    choose('BR');
    expect([now().p.mana.B, now().p.mana.R, now().p.bf.length]).toEqual([1, 1, 1]);
    start({ p: { bf: ['swamp', 'swamp', 'swamp', 'forest'] }, o: { bf: ['swamp'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { o: { ...now().o, bf: [...now().o.bf, { ...real('blight_spectral', 'o'), enchantedLandIid: 'p-swamp' }] } } });
    host.apply({ type: 'TAP_LAND', who: 'p', iid: 'p-swamp' });
    expect(untilAsked().options.map(o => o.id)).toEqual(['p-swamp1', 'p-swamp2']);
    choose('p-swamp2');
    expect(now().o.bf.find(c => c.id === 'blight_spectral').enchantedLandIid).toBe('p-swamp2');
  });

  it('Shock Wave and Prismatic Blast offer no X that the lands can\'t pay for', () => {
    const lands = ['mountain', 'mountain', 'mountain', 'mountain', 'island', 'forest'];
    const asked = start({ p: { bf: lands, hand: ['shock_wave', 'prismatic_blast', 'fireblast_spectral'] } });
    expect(Object.fromEntries(asked.playable.map(o => [o.iid.slice(2), o.maxX]))).toEqual({ shock_wave: 3, prismatic_blast: 4, fireblast_spectral: 4 });
    play('prismatic_blast', { target: 'o', x: 4 });
    expect([now().o.life, now().p.bf.filter(c => c.tapped).length]).toEqual([16, 5]);
  });

  it('Plasma Balls and Grenade ask for the way and the other targets', () => {
    start({ p: { bf: ['mountain', 'mountain', 'mountain', 'swamp'], hand: ['plasma_balls'] }, o: { bf: ['craw_wurm'] } });
    expect(play('plasma_balls', { target: 'o' }).options.map(o => o.id)).toEqual(['plain', 'B', 'cancel']);
    expect(choose('B').options.map(o => o.id)).toEqual(['p', 'o-craw_wurm', 'cancel']);
    choose('o-craw_wurm');
    expect([now().o.life, now().o.bf[0].damage]).toEqual([18, 2]);
    expect(offered(start({ p: { bf: ['mountain', 'mountain', 'mountain'], hand: ['grenade'] } }))).toEqual([]);
    expect(offered(start({ p: { bf: ['mountain', 'mountain', 'mountain'], hand: ['grenade'] }, o: { bf: ['craw_wurm'] } }))).toEqual(['grenade']);
  });

  it('Mana Beetle can be used from the graveyard, and lies beside the hand', () => {
    const asked = start({ p: { bf: ['swamp'], hand: ['hypnotic_specter'], gy: [real('mana_beetle', 'p')] } });
    expect(offered(asked)).toEqual(['mana_beetle']);
    expect(duelView(now()).you.graveyard[0]).toMatchObject({ besideHand: true });
    expect(offered(play('mana_beetle'))).toEqual(['hypnotic_specter']);
  });

  it('Pax Oliphant can attack if a land can pay for it, and Atlas brings a second land drop', () => {
    const asked = lands => { start({ p: { bf: ['pax_oliphant', 'atlas', ...lands] } }); act({ type: 'toCombat' }); return untilAsked(); };
    expect([asked(['plains']).attackers, asked(['forest']).attackers]).toEqual([['p-pax_oliphant', 'p-atlas'], ['p-atlas']]);
    start({ p: { bf: ['atlas'], hand: ['swamp', 'island', 'forest'] } });
    play('swamp');
    expect(offered(play('island'))).toEqual([]);
  });

  it('Tinkerer: the player pays for the card with a land', () => {
    start({ p: { bf: ['tinkerer', 'island', 'island', 'island', 'island', 'island'], hand: ['juggernaut'], lib: ['swamp', 'swamp', 'swamp'] } });
    expect(play('juggernaut').options.map(o => o.label)).toEqual(['Draw a card', 'Not now']);
    choose('PAY');
    expect([now().p.hand.length, now().p.bf.filter(c => c.id === 'island').every(c => c.tapped)]).toEqual([1, true]);
  });

  it('Alter Land asks for the type, for more lands of that type, and for the new one', () => {
    const asked = start({ p: { bf: ['forest', 'forest', 'forest', 'forest', 'forest'], hand: ['alter_land'] }, o: { bf: ['badlands', 'mountain', 'plains'] } });
    expect(targetsOf(asked, 'alter_land')).toHaveLength(8);
    expect(play('alter_land', { target: 'o-badlands', x: 2 }).options.map(o => o.id)).toEqual(['Swamp', 'Mountain', 'cancel']);
    expect(choose('Mountain').options.map(o => o.id)).toEqual(['o-mountain', 'cancel']);
    expect(choose('o-mountain').options.map(o => o.id)).toEqual(['Plains', 'Island', 'Swamp', 'Forest', 'cancel']);
    choose('Island');
    expect(now().o.bf.map(c => landColors(c, now()))).toEqual([['B', 'U'], ['U'], ['W']]);
  });

  it('Forbidden Lore: the land offers its ability, and still makes mana', () => {
    start({ p: { bf: ['forest', 'forest', 'plains', 'grizzly_bears'], hand: ['forbidden_lore_spectral', 'savannah_lions'] } });
    expect(offered(play('forbidden_lore_spectral', { target: 'p-plains' }))).toEqual(['plains', 'savannah_lions']);
    expect(play('plains', { target: 'p-grizzly_bears' }).options.map(o => o.label)).toEqual(['+1/+0', '+0/+2']);
    expect(offered(choose('POWER'))).toEqual([]);
  });

  it('Keldon Walker asks for one land of each kind', () => {
    start({ p: { bf: ['keldon_walker', 'forest', 'forest', 'swamp'] } });
    expect(play('keldon_walker').options.map(o => o.id)).toEqual(['p-forest', 'p-swamp', 'cancel']);
  });

  it('Grim Reaper asks who dies and who pays, and an Antimana needs a tapped land', () => {
    const asked = start({ p: { bf: ['grim_reaper', 'grizzly_bears', 'swamp'], hand: ['blue_red_antimana'] }, o: { bf: ['craw_wurm'] } });
    expect(offered(asked)).toEqual(['grim_reaper']);
    expect(play('grim_reaper', { target: 'o-craw_wurm' }).options.map(o => o.id)).toEqual(expect.arrayContaining(['p-grizzly_bears']));
    choose('p-grizzly_bears');
    expect([now().o.bf, mine('grizzly_bears')]).toEqual([[], undefined]);
    const island = { ...real('island', 'p'), tapped: true };
    const s = start({ p: { bf: ['forest'], hand: ['blue_red_antimana'] } });
    expect(offered(s)).toEqual([]);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...now().p, bf: [island] } } });
    expect(offered(untilAsked())).toEqual(['blue_red_antimana']);
  });

  it('Hyperactivity is offered for a tapped creature, and Earthshake for a red permanent', () => {
    start({ p: { bf: ['forest', 'island', 'forest', 'island', 'forest', 'island', 'island'], hand: ['hyperactivity'] }, o: { bf: ['craw_wurm'] } });
    expect(offered(play('hyperactivity', { target: 'o-craw_wurm' }))).toEqual([]);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { o: { ...now().o, bf: now().o.bf.map(c => ({ ...c, tapped: true })) } } });
    expect(offered(untilAsked())).toEqual(['hyperactivity']);
    expect(targetsOf(start({ p: { bf: ['plains', 'island'], hand: ['earthshake'] }, o: { bf: ['hill_giant', 'craw_wurm'] } }), 'earthshake')).toEqual(['o-hill_giant']);
  });

  it('Dale pays for two colors, and Lunar Ring only in the opponent\'s turn', () => {
    expect(offered(start({ p: { bf: ['dale'], hand: ['brown_fungus', 'forest'] } }))).toEqual(['brown_fungus', 'dale']);
    play('brown_fungus');
    expect(mine('brown_fungus')).toBeTruthy();
    expect(offered(start({ p: { bf: ['lunar_ring'], hand: ['iron_rose'] } }))).toEqual([]);
  });

  it('Scroll of Papyrus asks for each color, and Ring of Undoing for a second target', () => {
    start({ p: { bf: ['scroll_of_papyrus'], hand: ['greisen_ibex'] } });
    play('scroll_of_papyrus');
    for (const color of ['R', 'W', 'W']) choose(color);
    expect(now().p.mana).toMatchObject({ R: 1, W: 2 });
    start({ p: { bf: ['ring_of_undoing', 'grizzly_bears', 'craw_wurm', 'hill_giant'] } });
    expect(play('ring_of_undoing', { target: 'p-craw_wurm' }).options.map(o => o.id)).toEqual(['p-grizzly_bears', 'p-hill_giant', 'cancel']);
    choose('p-hill_giant');
    expect(now().p.hand.map(c => c.id).sort()).toEqual(['craw_wurm', 'hill_giant']);
  });

  it('Madness keeps a creature from tapping, and Pettey\'s Hex goes on any permanent', () => {
    const mad = { ...real('prodigal_sorcerer', 'p'), toughness: 3, enchantments: [{ iid: 'm', name: 'Madness', mod: { mad: true }, controller: 'o' }] };
    expect(offered(start({ p: { bf: [mad] }, o: { bf: ['hill_giant'] } }))).toEqual([]);
    expect(targetsOf(start({ p: { bf: ['underground_sea', 'swamp', 'swamp'], hand: ['petteys_hex'] }, o: { bf: ['howling_mine', 'forest'] } }), 'petteys_hex')).toEqual(expect.arrayContaining(['o-howling_mine', 'o-forest']));
  });

  it('Color Blindness and Mana Explosion count as the player\'s mana', () => {
    expect(offered(start({ p: { bf: ['color_blindness', 'island', 'mountain'], hand: ['grizzly_bears', 'white_knight'] } }))).toEqual(['grizzly_bears']);
    play('grizzly_bears');
    expect(mine('grizzly_bears')).toBeTruthy();
    start({ p: { bf: ['swamp', 'mountain', 'savannah', 'savannah'], hand: ['mana_explosion', 'serra_angel'] } });
    expect(offered(play('mana_explosion'))).toEqual([]);
    start({ p: { bf: ['swamp', 'mountain', 'forest', 'forest'], hand: ['mana_explosion', 'serra_angel'] } });
    expect(offered(play('mana_explosion'))).toEqual(['serra_angel']);
  });

  it('Swarm asks how often to kick it, and Multichannel which mana to add', () => {
    start({ p: { bf: ['savannah', 'savannah', 'savannah', 'savannah', 'savannah'], hand: ['swarm'] } });
    expect(play('swarm').options.map(o => o.id)).toEqual(['0', '1', 'cancel']);
    choose('1');
    expect(mine('swarm').counters.P1P1).toBe(1);
    start({ p: { bf: ['bayou', 'bayou'], hand: ['multichannel'] } });
    expect(play('multichannel').options.map(o => o.id)).toEqual(['W', 'U', 'B', 'R', 'G', 'none']);
    choose('R');
    choose('R');
    choose('none');
    expect([now().p.mana.R, now().p.life]).toEqual([2, 18]);
  });

  it('Equipment, Lightning Rod and the cards that make both players choose', () => {
    start({ p: { bf: ['mountain', 'mountain', 'mountain', 'grizzly_bears'], hand: ['paxins_winged_boots'] } });
    expect(play('paxins_winged_boots').options.map(o => o.id)).toEqual(['p-grizzly_bears', 'NONE']);
    choose('p-grizzly_bears');
    expect(duelView(now()).battlefield.find(c => c.id === 'paxins_winged_boots').attachedTo).toBe('p-grizzly_bears');
    const rod = start({ p: { bf: ['lightning_rod'] }, o: { bf: ['prodigal_sorcerer', 'forest'] } });
    expect(targetsOf(rod, 'lightning_rod')).toContain('o-prodigal_sorcerer');
    expect(targetsOf(play('lightning_rod', { target: 'o-prodigal_sorcerer' }), 'lightning_rod')).not.toContain('o-prodigal_sorcerer');
    start({ p: { bf: ['scrubland', 'scrubland', 'scrubland', 'scrubland', 'grizzly_bears', 'hill_giant'], hand: ['population_control'] }, o: { bf: ['serra_angel', 'craw_wurm'] } });
    expect(play('population_control').options.map(o => o.id)).toEqual(['p-grizzly_bears', 'p-hill_giant']);
    choose('p-grizzly_bears');
    expect([now().p.life, now().o.bf.length]).toEqual([22, 1]);
  });

  it('Landfall asks for each land and each point of damage, and Lucky Number for X', () => {
    start({ p: { bf: ['underground_sea', 'underground_sea', 'swamp', 'swamp'], hand: ['landfall'] }, o: { bf: ['grizzly_bears', 'hill_giant'] } });
    const second = choose(play('landfall').options[0].id);
    expect([second.options.length, now().p.bf.length]).toEqual([4, 4]);
    choose(second.options[0].id);
    choose('NONE');
    choose('o-grizzly_bears');
    choose('o-grizzly_bears');
    expect([now().p.bf.length, now().o.bf.map(c => c.id)]).toEqual([2, ['hill_giant']]);
    start({ p: { bf: ['tropical_island', 'tropical_island', 'forest', 'forest'], hand: ['lucky_number'] } });
    play('lucky_number', { x: 2 });
    expect(mine('lucky_number').chosenNumber).toBe(2);
  });
  it('Unnatural Selection asks for a target and for X, and lent cards are played from beside the hand', () => {
    start({ p: { bf: ['bayou', 'bayou', 'mountain', 'mountain'], hand: ['unnatural_selection_spectral'], lib: cards(['fireball'], 'p') }, o: { bf: ['hill_giant'] } });
    expect(play('unnatural_selection_spectral').options.map(o => o.id)).toEqual(['PLAY', 'NO']);
    expect(choose('PLAY').options.map(o => o.label)).toContain('2');
    expect(choose('2').options.map(o => o.id)).toEqual(expect.arrayContaining(['o', 'o-hill_giant']));
    choose('o');
    expect([now().o.life, now().p.lib.length]).toEqual([18, 0]);
    const lent = start({ p: { bf: ['mountain', 'mountain', 'mountain', 'mountain'] }, o: { exile: cards(['hill_giant'], 'p').map(c => ({ ...c, playBy: 'p' })) } });
    expect(offered(lent)).toContain('hill_giant');
    expect(duelView(now()).you.graveyard).toEqual([expect.objectContaining({ besideHand: true })]);
    play('hill_giant');
    expect([mine('hill_giant').name, now().o.exile]).toEqual(['Hill Giant', []]);
  });

  it('Semaphore: offers only what it isn\'t paid with', () => {
    const asked = start({ p: { bf: ['tundra', 'plains', 'island', 'forest'], hand: ['semaphore'] }, o: { bf: ['hill_giant'] } });
    expect(targetsOf(asked, 'semaphore')).toEqual(['o-hill_giant', 'p-forest', 'p-island', 'p-plains', 'p-tundra']);
    expect(play('semaphore', { target: 'p-island' }).options.map(o => o.id)).toEqual(['o-hill_giant', 'cancel']);
    choose('o-hill_giant');
    expect(now().p.bf.filter(c => !c.tapped).map(c => c.id)).toEqual(['island', 'semaphore']);
  });

  it('Pipe offers the targets the spell could have, and the opponent\'s Discovered Country gives mana', () => {
    start({ o: { bf: ['discovered_country'] } });
    const usable = asked => asked.playable.some(c => c.iid === 'o-discovered_country');
    expect(usable(untilAsked())).toBe(false);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { o: { ...now().o, bf: now().o.bf.map(c => ({ ...c, tapped: true })) } } });
    expect(usable(untilAsked())).toBe(true);
    start({ p: { bf: ['volcanic_island', 'volcanic_island', 'volcanic_island', 'taiga', 'taiga', 'taiga'], hand: ['pipe'] }, o: { bf: ['hill_giant'] }, active: 'o',
      stack: [{ id: 'x', card: real('lightning_bolt', 'o'), caster: 'o', targets: ['p'], xVal: 1 }], priorityWindow: true });
    expect(targetsOf(untilAsked(), 'pipe')).toEqual(['o-lightning_bolt']);
    expect(play('pipe', { target: 'o-lightning_bolt' }).options.map(o => o.id)).toContain('0:o-hill_giant');
    choose('0:o-hill_giant');
    expect([now().p.life, now().o.bf]).toEqual([20, []]);
  });
  it('Half mana is tapped in pairs, and Fusion asks for a second creature of the same player', () => {
    const asked = start({ p: { bf: ['undiscovered_country', 'mox_diamond_spectral', 'forest'], hand: ['grizzly_bears'] } });
    expect(offered(asked)).toContain('grizzly_bears');
    play('grizzly_bears');
    expect([mine('grizzly_bears').name, now().p.bf.filter(c => c.tapped).length, now().p.life]).toEqual(['Grizzly Bears', 3, 20]);
    expect(offered(start({ p: { bf: ['undiscovered_country', 'forest'], hand: ['grizzly_bears'] } }))).toEqual([]);
    const fuse = start({ p: { bf: ['volcanic_island', 'volcanic_island', 'volcanic_island', 'volcanic_island', 'volcanic_island', 'prodigal_sorcerer', 'samite_healer'], hand: ['fusion'] }, o: { bf: ['hill_giant'] } });
    expect(targetsOf(fuse, 'fusion')).toEqual(['p-prodigal_sorcerer', 'p-samite_healer']);
    expect(play('fusion', { target: 'p-samite_healer' }).options.map(o => o.id)).toEqual(['p-prodigal_sorcerer', 'cancel']);
    const after = choose('p-prodigal_sorcerer');
    expect(now().p.bf.some(c => c.name === 'Samite Healer + Prodigal Sorcerer')).toBe(true);
    play('samite_healer', { target: 'o' });
    choose(untilAsked().options.find(o => /deals 1 damage/.test(o.label)).id);
    expect([after.kind, now().o.life]).toEqual(['main', 19]);
  });

  it('Spectral Chaos: the player goes on with what the opponent had', () => {
    start({ p: { bf: ['tundra', 'tundra', 'tundra', 'tundra', 'badlands', 'badlands', 'badlands', 'badlands', 'forest', 'forest'], hand: ['spectral_chaos'], life: 2 }, o: { bf: ['craw_wurm'], life: 15 } });
    const asked = play('spectral_chaos');
    expect([now().p.life, now().active, asked.kind, duelView(now()).battlefield.find(c => c.id === 'craw_wurm').controller]).toEqual([15, 'p', 'main', 'p']);
  });
});
