/**
 * @module-tag engine
 */
// Triggers in the Godot duel: they go on the stack one by one, say what they do,
// and resolve from there. SYSTEMS.md S17.4.4.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALL_CARDS } from '../../data/cards.js';
import { rollout } from '../../engine/MCTS.js';
import { createDuelFlow } from '../duelFlow.js';
import { createDuelHost } from '../duelHost.js';

let host;
let flow;
let made;

const byId = id => ALL_CARDS.find(c => c.id === id);
function card(id, controller, over = {}) {
  made[id] = (made[id] ?? 0) + 1;
  return {
    ...byId(id), iid: made[id] > 1 ? `${id}${made[id]}` : id, controller, tapped: false, summoningSick: false, damage: 0,
    counters: {}, enchantments: [], eotBuffs: [], ...over,
  };
}
/** An aura as the engine keeps it on its host. */
const aura = (id, controller) => ({ iid: id, name: byId(id).name, mod: { ...byId(id).mod }, controller, cardData: { ...byId(id), iid: id } });

const act = action => JSON.parse(flow.act(JSON.stringify(action)));
function untilAsked() {
  const events = [];
  for (;;) {
    const step = JSON.parse(flow.next());
    events.push(...step.events);
    if (step.waiting) return { ...step.waiting, view: step.view, events };
  }
}
function start({ p = {}, o = {}, ...rest } = {}) {
  const s = host.current();
  const side = (w, { bf = [], hand = [], ...more }) => {
    const cards = ids => ids.map(id => (typeof id === 'string' ? card(id, w) : id));
    return { ...s[w], bf: cards(bf), hand: cards(hand), gy: [], life: 20, ...more };
  };
  host.apply({
    type: 'DEBUG_SET_ACTIVE',
    patch: { phase: 'MAIN_1', active: 'p', turn: 5, landsPlayed: 0, ...rest, p: side('p', p), o: side('o', o) },
  });
  return untilAsked();
}
const now = () => host.current();
const triggersIn = events => events.filter(e => e.type === 'cast' && e.item.trigger != null).map(e => e.item);
/** On to the next upkeep of the player, from the end of the opponent's turn. */
const upkeep = setup => start({ phase: 'CLEANUP', active: 'o', ...setup });

beforeEach(() => {
  made = {};
  host = createDuelHost();
  flow = createDuelFlow(host);
  flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE' }));
  untilAsked();
  act({ type: 'keep' });
});
afterEach(() => host.end());

describe('@engine Triggers on the stack', () => {
  it('Juzam Djinn: is announced before it hurts', () => {
    const { events } = upkeep({ p: { bf: ['juzam_djinn'] } });
    const at = type => events.findIndex(e => e.type === type && (e.item?.card.id === 'juzam_djinn' || e.who === 'p'));
    expect(triggersIn(events)).toMatchObject([
      { who: 'p', ability: true, targets: ['p'], trigger: 'At the beginning of your upkeep, this creature deals 1 damage to you.' },
    ]);
    expect(events.findIndex(e => e.type === 'cast')).toBeLessThan(at('life'));
    expect(now().p.life).toBe(19);
  });

  it('says nothing for a trigger that would do nothing', () => {
    const { events } = upkeep({ p: { hand: ['forest'] }, o: { bf: ['black_vise'] } });
    expect(triggersIn(events)).toEqual([]);
  });

  it('Wanderlust: shows the aura, not the creature it is on', () => {
    const { events } = upkeep({ p: { bf: [card('grizzly_bears', 'p', { enchantments: [aura('wanderlust', 'o')] })] } });
    expect(triggersIn(events)).toMatchObject([{ who: 'o', card: { id: 'wanderlust' } }]);
    expect(now().p.life).toBe(19);
  });

  it('Spirit Link: its caster gains the life from the stack', () => {
    start({ o: { bf: [card('hill_giant', 'o', { enchantments: [aura('spirit_link', 'p')] })] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'COMBAT_AFTER_BLOCKERS', active: 'o', attackers: ['hill_giant'], blockers: {} } });
    host.apply({ type: 'ADVANCE_PHASE' });
    expect(now().p.life).toBe(17);
    expect(now().stack).toMatchObject([{ caster: 'p', isAbility: true, card: { name: 'Spirit Link' } }]);
    host.apply({ type: 'RESOLVE_STACK' });
    expect([now().p.life, now().o.life]).toEqual([20, 20]);
  });

  it("puts the active player's triggers on the stack first, so the other player's resolve first", () => {
    start({ phase: 'UNTAP', active: 'p', p: { bf: ['juzam_djinn'], hand: Array(6).fill('forest') }, o: { bf: ['black_vise'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'UNTAP', active: 'p', p: { ...now().p, life: 20 } } });
    host.apply({ type: 'ADVANCE_PHASE' });
    expect(now().stack.map(i => i.card.id)).toEqual(['juzam_djinn', 'black_vise']);
    expect(now().p.life).toBe(20);
  });

  it('Black Vise: a reply can save you damage', () => {
    const asked = upkeep({ p: { bf: ['mountain'], hand: ['lightning_bolt', ...Array(4).fill('forest')] }, o: { bf: ['black_vise'] } });
    expect(asked.kind).toBe('reply');
    act({ type: 'play', iid: 'lightning_bolt', target: 'o' });
    untilAsked();
    expect([now().p.life, now().o.life]).toEqual([20, 17]);
  });

  it('mana for a spell comes first: Manabarbs hurts once the spell is cast', () => {
    start({ p: { bf: ['mountain', 'mountain'], hand: ['lightning_bolt'] }, o: { bf: ['manabarbs'] } });
    act({ type: 'play', iid: 'lightning_bolt', target: 'o' });
    expect(now().stack.map(i => i.card.id)).toEqual(['lightning_bolt', 'manabarbs']);
    untilAsked();
    expect([now().p.life, now().o.life]).toEqual([19, 17]);
  });

  it('City of Brass hurts whoever taps it', () => {
    start({ p: { bf: ['city_of_brass'], hand: ['lightning_bolt'] } });
    act({ type: 'play', iid: 'lightning_bolt', target: 'o' });
    untilAsked();
    expect(now().p.life).toBe(19);
  });

  it('Soul Net: asks when its trigger resolves', () => {
    start({ p: { bf: ['soul_net', 'mountain', 'mountain'], hand: ['lightning_bolt'] }, o: { bf: ['grizzly_bears'] } });
    act({ type: 'play', iid: 'lightning_bolt', target: 'grizzly_bears' });
    const asked = untilAsked();
    expect(asked).toMatchObject({ kind: 'choice', title: 'Soul Net' });
    expect(triggersIn(asked.events)).toHaveLength(1);
    act({ type: 'choose', id: 'pay' });
    untilAsked();
    expect(now().p.life).toBe(21);
  });

  it('Force of Nature: the cost is asked when the trigger resolves', () => {
    const asked = upkeep({ p: { bf: ['force_of_nature', ...Array(4).fill('forest')] } });
    expect(asked.kind).toBe('choice');
    expect(triggersIn(asked.events)).toHaveLength(1);
    act({ type: 'choose', id: 'PAY_GGGG' });
    untilAsked();
    expect(now().p.life).toBe(20);
  });

  it('a sacrifice cost needs its permanent: nothing happens to one that is gone', () => {
    start({ p: { bf: ['stasis'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'UNTAP', active: 'p' } });
    host.apply({ type: 'ADVANCE_PHASE' });
    expect(now().stack).toHaveLength(1);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...now().p, bf: [] } } });
    host.apply({ type: 'RESOLVE_STACK' });
    expect(now().pendingUpkeepChoice).toBeNull();
  });

  it('damage does not need its source any more', () => {
    start({ p: { bf: ['juzam_djinn'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'UNTAP', active: 'p' } });
    host.apply({ type: 'ADVANCE_PHASE' });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { p: { ...now().p, bf: [] } } });
    host.apply({ type: 'RESOLVE_STACK' });
    expect(now().p.life).toBe(19);
  });

  it("the AI's lookahead plays on from a stack with triggers, and leaves the duel alone", () => {
    start({ p: { bf: ['juzam_djinn'], life: 1 } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'UNTAP', active: 'p' } });
    host.apply({ type: 'ADVANCE_PHASE' });
    const before = JSON.stringify(now());
    expect(now().stack).toHaveLength(1);
    expect(rollout(now(), 2)).toBe('o'); // The waiting trigger is what kills the player.
    expect(JSON.stringify(now())).toBe(before);
  });

  it('going to combat stops at a trigger, and then goes on', () => {
    start({ p: { bf: ['battering_ram'] } });
    const events = [...act({ type: 'toCombat' }).events, ...untilAsked().events];
    expect(triggersIn(events)).toMatchObject([{ card: { id: 'battering_ram' } }]);
    expect(now().phase).toBe('COMBAT_ATTACKERS');
  });

  it('gives every card with a trigger something to say', () => {
    // Colossus of Sardia only has an ability to use during upkeep, which the engine offers then.
    for (const c of ALL_CARDS.filter(x => (x.upkeep && !/OrphanCheck|sacrificeSelf/.test(x.upkeep)) || x.triggeredAbilities)) {
      expect(c.text, c.name).toMatch(/when|at the beginning|at end of|during your upkeep|leaves the battlefield/i);
    }
  });
});

describe('@engine Cards that had a trigger in their text only', () => {
  /** The opponent attacks with everything given here, and the player doesn't block. */
  const hitBy = (attackers, p = {}) => {
    start({ p, o: { bf: attackers } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'COMBAT_AFTER_BLOCKERS', active: 'o', attackers: now().o.bf.map(c => c.iid), blockers: {} } });
    host.apply({ type: 'ADVANCE_PHASE' });
  };
  /** From main phase 2 to the end of the turn. */
  const endStep = setup => {
    start({ phase: 'MAIN_2', ...setup });
    host.apply({ type: 'ADVANCE_PHASE' });
  };
  const resolveAll = () => { while (now().stack.length) host.apply({ type: 'RESOLVE_STACK' }); };
  const inPlay = iid => [...now().p.bf, ...now().o.bf].find(c => c.iid === iid);

  it('Hypnotic Specter: costs a card at random, once, and only when it hurts', () => {
    hitBy(['hypnotic_specter'], { hand: ['forest', 'island', 'swamp'] });
    expect(now().stack.map(i => i.card.id)).toEqual(['hypnotic_specter']);
    expect(now().p.hand).toHaveLength(3);
    resolveAll();
    expect([now().p.life, now().p.hand.length, now().p.gy.length]).toEqual([18, 2, 1]);
  });

  it('Hypnotic Specter: does nothing if its damage is prevented', () => {
    hitBy(['hypnotic_specter'], { hand: ['forest'], damageShield: 2 });
    expect(now().stack).toEqual([]);
    expect([now().p.life, now().p.hand.length]).toEqual([20, 1]);
  });

  it('Hypnotic Specter: lets you cast an instant before it can be discarded', () => {
    hitBy(['hypnotic_specter'], { bf: ['mountain'], hand: ['lightning_bolt'] });
    const asked = untilAsked();
    expect(asked.kind).toBe('reply');
    act({ type: 'play', iid: 'lightning_bolt', target: 'o' });
    untilAsked();
    expect(now().o.life).toBe(17);
  });

  it('Erg Raiders: hurt you if they stay home, but not on the turn they came', () => {
    endStep({ p: { bf: ['erg_raiders'] } });
    resolveAll();
    expect(now().p.life).toBe(18);
    made = {};
    endStep({ p: { bf: [card('erg_raiders', 'p', { summoningSick: true })] } });
    expect(now().stack).toEqual([]);
    made = {};
    start({ phase: 'MAIN_2', p: { bf: ['erg_raiders'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { turnState: { ...now().turnState, attackedThisCombat: ['erg_raiders'] } } });
    host.apply({ type: 'ADVANCE_PHASE' });
    expect(now().stack).toEqual([]);
  });

  it('Whirling Dervish: grows at the end of a turn in which it hurt the opponent', () => {
    hitBy(['whirling_dervish']);
    expect(now().p.life).toBe(19);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'MAIN_2' } });
    host.apply({ type: 'ADVANCE_PHASE' });
    resolveAll();
    expect(inPlay('whirling_dervish').counters.P1P1).toBe(1);
    made = {};
    endStep({ p: { bf: ['whirling_dervish'] } });
    expect(now().stack).toEqual([]);
  });

  it('Whirling Dervish: has protection from black', () => {
    const asked = start({ p: { bf: ['swamp', 'swamp', 'grizzly_bears'], hand: ['terror'] }, o: { bf: ['whirling_dervish'] } });
    expect(asked.playable.find(o => o.iid === 'terror').targets).not.toContain('whirling_dervish');
  });

  it('Land Tax: the player picks each basic land, and can stop early', () => {
    const asked = upkeep({ p: { bf: ['land_tax'], lib: ['plains', 'island', 'forest', 'forest'].map(id => card(id, 'p')) }, o: { bf: ['mountain'] } });
    expect(asked).toMatchObject({ kind: 'choice' });
    expect(asked.options.map(o => o.label)).toEqual(['Plains', 'Island', 'Forest', 'None']);
    act({ type: 'choose', id: asked.options[2].id });
    const again = untilAsked();
    expect(again.options.map(o => o.label)).toEqual(['Plains', 'Island', 'Forest', 'No more']);
    act({ type: 'choose', id: 'NONE' });
    untilAsked();
    expect(now().p.hand.map(c => c.name)).toContain('Forest');
    expect(now().p.lib.length + now().p.hand.length).toBe(4);
  });

  it('Land Tax: asks once when there is only one kind of land', () => {
    const asked = upkeep({ p: { bf: ['land_tax'], lib: ['forest', 'forest', 'forest', 'forest'].map(id => card(id, 'p')) }, o: { bf: ['mountain'] } });
    act({ type: 'choose', id: asked.options[0].id });
    untilAsked();
    expect(now().p.hand.filter(c => c.name === 'Forest').length).toBeGreaterThanOrEqual(3);
    expect(now().p.lib.length).toBeLessThanOrEqual(1);
  });

  it('Verduran Enchantress: offers a card for each enchantment you cast', () => {
    start({ p: { bf: ['verduran_enchantress', 'forest', 'forest'], hand: ['wild_growth', 'giant_growth'] } });
    const { events } = act({ type: 'play', iid: 'wild_growth', target: 'forest' });
    const asked = untilAsked();
    expect(triggersIn([...events, ...asked.events])).toMatchObject([{ who: 'p', card: { id: 'verduran_enchantress' } }]);
    expect(asked).toMatchObject({ kind: 'choice', title: 'Verduran Enchantress' });
    act({ type: 'choose', id: 'draw' });
    untilAsked();
    expect(now().p.hand).toHaveLength(2);
    act({ type: 'play', iid: 'giant_growth', target: 'verduran_enchantress' });
    expect(triggersIn(untilAsked().events)).toEqual([]);
  });

  it("Verduran Enchantress: the opponent's is announced too, and draws", () => {
    start({ p: { bf: ['forest'] }, o: { bf: ['verduran_enchantress', 'forest'], hand: ['wild_growth'] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { active: 'o', phase: 'MAIN_1' } });
    host.apply({ type: 'TAP_LAND', who: 'o', iid: 'forest2', mana: 'G' });
    host.apply({ type: 'CAST_SPELL', who: 'o', iid: 'wild_growth', tgt: 'forest2', xVal: 0 });
    expect(now().stack.map(i => [i.card.id, i.caster])).toEqual([['wild_growth', 'o'], ['verduran_enchantress', 'o']]);
    const library = now().o.lib.length;
    host.apply({ type: 'RESOLVE_STACK' });
    host.apply({ type: 'RESOLVE_CHOICE', optionId: now().pendingChoice.options[0].id });
    expect(now().o.lib).toHaveLength(library - 1);
  });

  it('Fungusaur: one counter each time it is damaged and lives', () => {
    start({ p: { bf: [card('fungusaur', 'p', { toughness: 5 }), ...Array(3).fill('mountain')], hand: ['lightning_bolt', 'shock', 'lightning_bolt'].filter(byId) } });
    act({ type: 'play', iid: 'lightning_bolt', target: 'fungusaur' });
    untilAsked();
    expect(inPlay('fungusaur').counters.P1P1).toBe(1);
    act({ type: 'play', iid: 'lightning_bolt2', target: 'fungusaur' });
    untilAsked();
    expect(inPlay('fungusaur')).toBeUndefined(); // 6 damage on a 3/6
    expect(now().stack).toEqual([]);
  });

  it('Fungusaur: two blockers at once count once', () => {
    start({ p: { bf: ['grizzly_bears', 'grizzly_bears'] }, o: { bf: [card('fungusaur', 'o', { toughness: 9 })] } });
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: {
      phase: 'COMBAT_AFTER_BLOCKERS', active: 'o', attackers: ['fungusaur'], blockers: { grizzly_bears: 'fungusaur', grizzly_bears2: 'fungusaur' },
      p: { ...now().p, bf: now().p.bf.map(c => ({ ...c, blocking: 'fungusaur' })) },
    } });
    host.apply({ type: 'ADVANCE_PHASE' });
    host.apply({ type: 'RESOLVE_CHOICE' }); // how it divides its damage
    expect(inPlay('fungusaur').damage).toBe(4);
    resolveAll();
    expect(inPlay('fungusaur').counters.P1P1).toBe(1);
  });

  it('Su-Chi: leaves mana behind, however it dies', () => {
    start({ p: { bf: ['su_chi', 'mountain', 'mountain'], hand: ['shatter'] } });
    act({ type: 'play', iid: 'shatter', target: 'su_chi' });
    host.apply({ type: 'RESOLVE_STACK' });
    expect(now().stack.map(i => i.card.id)).toEqual(['su_chi']);
    host.apply({ type: 'RESOLVE_STACK' });
    expect(now().p.mana.C).toBe(4);
  });

  it('Mana Crypt: hurts about half the time', () => {
    const lives = Array.from({ length: 40 }, () => { made = {}; upkeep({ p: { bf: ['mana_crypt'] } }); return now().p.life; });
    expect(new Set(lives)).toEqual(new Set([17, 20]));
  });

  it.each(['dandan', 'sea_serpent'])('%s: only attacks a player with an Island, and is lost without one of your own', id => {
    const canAttack = land => { made = {}; return start({ p: { bf: ['island', id] }, o: { bf: [land] } }).canAttack; };
    expect([canAttack('forest'), canAttack('island')]).toEqual([false, true]);
    made = {};
    const { events } = (start({ phase: 'MAIN_2', p: { bf: [id, 'forest'] } }), act({ type: 'endTurn' }), { events: [] });
    const later = untilAsked();
    expect(events.concat(later.events).some(e => e.type === 'cast' && e.item.trigger === 'When you control no Islands, sacrifice this creature.')).toBe(true);
    expect(inPlay(id)).toBeUndefined();
  });

  it("Dandan: the opponent doesn't send it at a player without an Island", () => {
    for (const [land, attacks] of [['forest', 0], ['island', 1]]) {
      made = {};
      const { events } = start({ phase: 'MAIN_1', active: 'o', p: { bf: [land] }, o: { bf: ['island', 'dandan'] } });
      expect(events.filter(e => e.type === 'attack')).toHaveLength(attacks);
    }
  });

  it('Unstable Mutation: shrinks its creature every upkeep, until it dies', () => {
    upkeep({ p: { bf: [card('grizzly_bears', 'p', { enchantments: [aura('unstable_mutation', 'p')] })] } });
    expect(inPlay('grizzly_bears').counters.M1M1).toBe(1);
    made = {};
    upkeep({ p: { bf: [card('grizzly_bears', 'p', { counters: { M1M1: 4 }, enchantments: [aura('unstable_mutation', 'p')] })] } });
    expect(inPlay('grizzly_bears')).toBeUndefined();
  });

  it('Thicket Basilisk: destroys what it fights at end of combat', () => {
    start({ phase: 'COMBAT_BLOCKERS', active: 'o', p: { bf: ['thicket_basilisk'] }, o: { bf: [card('craw_wurm', 'o', { attacking: true })] }, attackers: ['craw_wurm'] });
    act({ type: 'block', blocks: { thicket_basilisk: 'craw_wurm' } });
    untilAsked();
    expect(inPlay('craw_wurm')).toBeUndefined();
  });

  it('Paralyze: {4} in the upkeep untaps the creature, and it stays untapped', () => {
    const asleep = () => card('grizzly_bears', 'p', { tapped: true, enchantments: [aura('paralyze', 'o')] });
    const asked = upkeep({ p: { bf: [asleep(), ...Array(4).fill('forest')] } });
    expect(asked).toMatchObject({ kind: 'choice', title: 'Untap Grizzly Bears?' });
    act({ type: 'choose', id: 'PAY' });
    untilAsked();
    expect(inPlay('grizzly_bears').tapped).toBe(false);
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'CLEANUP', active: 'o', stack: [], priorityWindow: false } });
    host.apply({ type: 'ADVANCE_PHASE' });
    expect(inPlay('grizzly_bears').tapped).toBe(false);
    made = {};
    upkeep({ p: { bf: [asleep(), 'forest'] } });
    expect(inPlay('grizzly_bears').tapped).toBe(true);
  });

  it('Sandals of Abdallah: are destroyed if their creature dies this turn', () => {
    start({ p: { bf: ['sandals_of_abdallah', 'grizzly_bears', ...Array(3).fill('mountain')], hand: ['lightning_bolt'] } });
    act({ type: 'play', iid: 'sandals_of_abdallah', target: 'grizzly_bears' });
    untilAsked();
    expect(inPlay('sandals_of_abdallah')).toBeDefined();
    act({ type: 'play', iid: 'lightning_bolt', target: 'grizzly_bears' });
    untilAsked();
    expect(inPlay('sandals_of_abdallah')).toBeUndefined();
  });

  it('War Barge: takes its creature with it, even one that would regenerate', () => {
    start({ p: { bf: ['war_barge', ...Array(5).fill('mountain')], hand: ['shatter'] }, o: { bf: [card('grizzly_bears', 'o', { regenerating: true })] } });
    act({ type: 'play', iid: 'war_barge', target: 'grizzly_bears' });
    untilAsked();
    act({ type: 'play', iid: 'shatter', target: 'war_barge' });
    untilAsked();
    expect(inPlay('grizzly_bears')).toBeUndefined();
  });
});
