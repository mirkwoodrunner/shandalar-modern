/**
 * @module-tag engine
 */
// Spectral Chaos in the Godot duel: what the player is offered, and that the set stays hidden until it is finished.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getCardById } from '../../data/cards.js';
import { CARD_DB_SPECTRAL_CHAOS } from '../../data/cardsSpectralChaos.js';
import { unsupportedCards } from '../cardSupport.js';
import { createDuelFlow } from '../duelFlow.js';
import { createDuelHost } from '../duelHost.js';
import { duelView } from '../duelView.js';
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
  it('has every card, and nobody gets to choose the set yet', () => {
    expect(unsupportedCards(CARD_DB_SPECTRAL_CHAOS, false)).toEqual([]);
    expect(SET_CHOICES.map(s => s.id ?? s.value)).toEqual(['CLASSIC']);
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
});
