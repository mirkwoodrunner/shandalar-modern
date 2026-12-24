/**
 * @module-tag engine
 */
// tests/scenarios/random-effects.test.js
// Every random effect of Faerie Dragon and Whimsy, how the AI plays them, and what else
// the last cards to get their rules do on the opponent's side of the table.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CARD_DB } from '../../src/data/cards.js';
import { duelReducer, getBF, getPow, getTou, hasKw, makeCardInstance, resolveEff } from '../../src/engine/DuelCore.js';
import { PHASE } from '../../src/engine/phases.js';
import { installSeededRandom } from '../../src/session/seededRandom.js';
import { makeState } from '../../src/engine/__tests__/_factory.js';

const card = (id, controller = 'p', over = {}) => ({ ...makeCardInstance(id, controller), iid: id, summoningSick: false, ...over });
const board = (p, o, more = {}) => makeState({ phase: PHASE.MAIN_1, active: 'p', turn: 2, pBf: p, oBf: o, ...more });

let restore;
beforeEach(() => { restore = installSeededRandom(11); });
afterEach(() => restore());

/** Resolves this over and over from the same board, and gathers the results by the name of what was played. */
function sample(state, source, caster, times) {
  const seen = new Map();
  for (let i = 0; i < times; i++) {
    const item = { id: `i${i}`, card: source, caster, targets: [], xVal: 1, isAbility: true };
    const after = resolveEff(state, item);
    const whim = after.whims?.[0];
    if (whim) seen.set(whim.as, [...(seen.get(whim.as) ?? []), { ...whim, after }]);
  }
  return seen;
}

describe('@engine Scenario: random effects', () => {
  it('Faerie Dragon plays each of its 20 effects on a random creature', () => {
    // The dragon can't choose what is protected from green, so the giant is the only other one.
    const dragon = card('faerie_dragon');
    const giant = card('hill_giant', 'o');
    const state = board([dragon], [giant, card('mox_ruby', 'o')]);
    const seen = sample(state, { ...dragon, effect: 'faerieDragon' }, 'p', 600);
    expect([...seen.keys()]).toHaveLength(20);

    const onGiant = as => {
      const { after } = seen.get(as).find(r => r.on === 'Hill Giant');
      return { after, giant: getBF(after, 'hill_giant') };
    };
    const strength = as => { const { after, giant: g } = onGiant(as); return `${getPow(g, after)}/${getTou(g, after)}`; };
    expect(['Berserk', 'Blood Lust', 'Giant Growth', 'Pradesh Gypsies', 'Sorceress Queen', 'Orcish Catapult'].map(strength))
      .toEqual(['6/3', '7/1', '6/6', '1/3', '0/2', '3/2']);
    expect(['Lifelace', 'Purelace', 'Chaoslace', 'Deathlace', 'Thoughtlace'].map(as => onGiant(as).giant.color)).toEqual(['G', 'W', 'R', 'B', 'U']);
    expect([onGiant('Jump'), onGiant('Helm of Chatzuk')].map(({ after, giant: g }) => [hasKw(g, 'FLYING', after), hasKw(g, 'BANDING', after)]))
      .toEqual([[true, false], [false, true]]);
    expect(onGiant('Lightning Bolt').after.o.gy.map(c => c.iid)).toEqual(['hill_giant']);
    expect(onGiant('Unsummon').after.o.hand.map(c => c.iid)).toEqual(['hill_giant']);
    expect(onGiant('Swords to Plowshares').after.o.exile.map(c => c.iid)).toEqual(['hill_giant']);
    expect([onGiant('Rod of Ruin').giant.damage, onGiant('Hurr Jackal').giant.cantRegenerateThisTurn]).toEqual([1, true]);
    // The player decides which way a Twiddle goes.
    const asked = onGiant('Twiddle').after;
    expect(asked.pendingChoice.options.map(o => o.id)).toEqual(['tap', 'untap']);
    expect(getBF(duelReducer(asked, { type: 'RESOLVE_CHOICE', optionId: 'tap' }), 'hill_giant').tapped).toBe(true);
    // Tawnos's Wand works on the weak dragon, and not on the giant.
    expect(seen.get("Tawnos's Wand").filter(r => r.on === 'Faerie Dragon').every(r => getBF(r.after, 'faerie_dragon').eotBuffs[0].unblockable)).toBe(true);
  });

  it("the AI's Faerie Dragon never stops to ask", () => {
    const dragon = card('faerie_dragon', 'o');
    const seen = sample(board([card('hill_giant')], [dragon]), { ...dragon, effect: 'faerieDragon' }, 'o', 300);
    expect([...seen.values()].flat().filter(r => r.after.pendingChoice)).toEqual([]);
    expect(getBF(seen.get('Twiddle').find(r => r.on === 'Hill Giant').after, 'hill_giant').tapped).toBe(true);
  });

  it('Whimsy plays each of its 16 effects', () => {
    const state = board(
      [card('forest')], [card('hill_giant', 'o'), card('mox_ruby', 'o')],
      { pHand: [card('giant_growth'), card('lightning_bolt')], oHand: [card('shatter', 'o')] },
    );
    const lib = w => ['grizzly_bears', 'plains', 'island', 'swamp'].map((id, i) => card(id, w, { iid: `${w}${i}` }));
    const full = { ...state, p: { ...state.p, lib: lib('p') }, o: { ...state.o, lib: lib('o') } };
    const seen = sample(full, { ...card('whimsy'), effect: 'whimsy' }, 'p', 800);
    expect([...seen.keys()]).toHaveLength(16);

    const [first] = ['p', 'o'].map(w => as => seen.get(as).find(r => r.on === w).after);
    const other = as => seen.get(as).find(r => r.on === 'o').after;
    const count = (s, zone) => [s.p[zone].length, s.o[zone].length];
    expect([count(first('Ancestral Recall'), 'hand'), count(other('Ancestral Recall'), 'hand')]).toEqual([[5, 1], [2, 4]]);
    expect([count(first('Millstone'), 'lib'), count(other('Millstone'), 'lib')]).toEqual([[2, 4], [4, 2]]);
    expect([first("Aladdin's Ring").p.life, other("Aladdin's Ring").o.life]).toEqual([16, 16]);
    expect([first('Healing Salve').p.life, other('Healing Salve').o.life]).toEqual([23, 23]);
    expect([first('The Hive').p.bf.length, other('The Hive').o.bf.length]).toEqual([2, 3]);
    expect([count(first('Sindbad'), 'lib'), count(other('Sindbad'), 'lib')]).toEqual([[3, 4], [4, 3]]);
    expect([first('Disrupting Scepter').pendingCleanupDiscard.count, other('Disrupting Scepter').o.hand.length]).toEqual([1, 0]);
    expect(seen.get('Crumble').every(r => r.after.o.gy[0].iid === 'mox_ruby')).toBe(true);
    expect(seen.get('Disenchant').every(r => r.after.o.gy[0].iid === 'mox_ruby')).toBe(true);
    expect(seen.get("Nevinyrral's Disk")[0].after.o.bf).toEqual([]);
    expect(seen.get('Fog')[0].after.fogActive).toBe(true);
    expect(new Set(seen.get('Fissure').map(r => r.on))).toEqual(new Set(['Hill Giant', 'Forest']));
    expect(new Set(seen.get('Time Elemental').map(r => r.on))).toEqual(new Set(['Hill Giant', 'Forest', 'Mox Ruby']));
    expect(new Set(seen.get('Bottle of Suleiman').map(r => `${r.after.p.life}/${r.after.p.bf.length}`))).toEqual(new Set(['15/1', '20/2']));
    // Whoever wins the flip gets a copy of a creature from one of the decks.
    const copies = seen.get("Pandora's Box").flatMap(r => [...r.after.p.bf, ...r.after.o.bf].filter(c => c.isToken));
    expect(new Set(copies.map(c => c.id))).toEqual(new Set(['grizzly_bears', 'hill_giant']));
  });

  it('Whimsy can make the player discard more than one card', () => {
    const hand = ['giant_growth', 'lightning_bolt', 'shatter'].map(id => card(id));
    const state = board([], [], { pHand: hand });
    const counts = new Set();
    for (let i = 0; i < 400; i++) {
      const after = resolveEff(state, { id: 'w', card: { ...card('whimsy'), effect: 'whimsy' }, caster: 'p', targets: [], xVal: 6 });
      if (after.pendingCleanupDiscard && after.p.hand.length) counts.add(after.pendingCleanupDiscard.count);
      expect(after.pendingCleanupDiscard?.count ?? 0).toBeLessThanOrEqual(after.p.hand.length);
    }
    expect(counts.has(2)).toBe(true);
  });

  it('The Abyss takes the weakest of the creatures that the AI controls', () => {
    const state = makeState({ phase: PHASE.UNTAP, active: 'o', pBf: [card('the_abyss')], oBf: [card('hill_giant', 'o'), card('grizzly_bears', 'o')] });
    const after = duelReducer(state, { type: 'ADVANCE_PHASE' });
    expect([after.pendingUpkeepChoice, after.o.gy.map(c => c.iid)]).toEqual([null, ['grizzly_bears']]);
  });

  it('Cyclone: the AI pays while it has the mana and would survive', () => {
    const upkeep = (life, forests) => {
      const mana = Array.from({ length: forests }, (_, i) => card('forest', 'o', { iid: `f${i}` }));
      const state = makeState({ phase: PHASE.UNTAP, active: 'o', oBf: [card('cyclone', 'o', { counters: { WIND: 1 } }), ...mana] });
      const after = duelReducer({ ...state, o: { ...state.o, life } }, { type: 'ADVANCE_PHASE' });
      return [Boolean(getBF(after, 'cyclone')), after.p.life, after.o.life];
    };
    expect([upkeep(20, 2), upkeep(20, 1), upkeep(2, 2)]).toEqual([[true, 18, 18], [false, 20, 20], [false, 20, 2]]);
  });

  it('no card is left without rules', () => {
    expect(CARD_DB.filter(c => c.effect === 'STUB')).toEqual([]);
  });
});
