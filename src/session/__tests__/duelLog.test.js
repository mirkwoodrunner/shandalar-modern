/**
 * @module-tag engine
 */
// What a player can read back about a duel, what a castle does to it, and
// giving up.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeCreature, makeLand, makeSpell } from '../../engine/__tests__/_factory.js';
import { CASTLE_MODIFIERS } from '../../engine/MapGenerator.js';
import { createDuelHost } from '../duelHost.js';
import { createDuelFlow } from '../duelFlow.js';
import { duelLog } from '../duelLog.js';

let host;
let flow;
const parse = json => JSON.parse(json);
const act = action => parse(flow.act(JSON.stringify(action)));
const texts = log => log.map(l => l.text);
/** Plays on until the duel asks something. Returns that step with every line since. */
function untilAsked() {
  const log = [];
  for (;;) {
    const step = parse(flow.next());
    log.push(...step.log);
    if (step.waiting) return { ...step, log };
  }
}
const begin = (more = {}) => parse(flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE', ...more })));
function position({ p = {}, o = {}, ...rest }) {
  const s = host.current();
  host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { ...rest, p: { ...s.p, ...p }, o: { ...s.o, ...o } } });
}

beforeEach(() => {
  host = createDuelHost();
  flow = createDuelFlow(host);
});
afterEach(() => host.end());

describe('@engine Duel log', () => {
  it('starts with the stakes and the first turn', () => {
    const { log, view } = begin({ ante: true });
    expect(texts(log)).toEqual([
      `You stake ${view.ante.yours[0].name}.`, `Your opponent stakes ${view.ante.theirs[0].name}.`, 'Turn 1, your turn',
    ]);
    expect(log[2].heading).toBe(true);
  });

  it('tells a spell, what it does, and how it ends', () => {
    begin();
    untilAsked();
    act({ type: 'keep' });
    untilAsked();
    const bolt = makeSpell('bolt', { name: 'Lightning Bolt', type: 'Instant', color: 'R', cost: 'R', cmc: 1, effect: 'damage3' });
    const mountain = makeLand('m0', { controller: 'p', name: 'Mountain', subtype: 'Basic Mountain', produces: ['R'], tapped: false });
    position({
      phase: 'MAIN_1', active: 'p', p: { hand: [bolt], bf: [mountain] },
      o: { hand: [], bf: [makeCreature('bear', { name: 'Grizzly Bears', controller: 'o', power: 2, toughness: 2 })] },
    });
    untilAsked();
    const cast = act({ type: 'play', iid: 'bolt', target: 'bear' });
    expect(texts([...cast.log, ...untilAsked().log])).toEqual([
      "You cast Lightning Bolt, on your opponent's Grizzly Bears.",
      "Your Lightning Bolt deals 3 damage to your opponent's Grizzly Bears.",
      "Your opponent's Grizzly Bears dies.",
    ]);
  });

  it('never names a card the opponent draws', () => {
    begin();
    untilAsked();
    let step = act({ type: 'keep' });
    const lines = [];
    for (let i = 0; i < 400 && step.view.turn < 6 && step.waiting?.kind !== 'over'; i++) {
      const kind = step.waiting?.kind;
      step = !kind ? parse(flow.next()) : kind === 'main' ? act({ type: 'endTurn' }) : kind === 'block' ? act({ type: 'block', blocks: {} })
        : kind === 'discard' ? act({ type: 'discard', iids: step.view.you.hand.slice(0, step.waiting.count).map(c => c.iid) }) : act({ type: 'pass' });
      lines.push(...step.log);
    }
    const draws = lines.filter(l => l.who === 'o' && / draws /.test(l.text));
    expect(draws.length).toBeGreaterThan(1);
    for (const { text } of draws) expect(text).toMatch(/^Your opponent draws (a card|\d+ cards)\.$/);
  });

  it('counts copies, and says whose card is meant', () => {
    const cards = new Map([
      ['a', { name: 'Grizzly Bears', who: 'p', creature: true }], ['b', { name: 'Grizzly Bears', who: 'p', creature: true }],
      ['c', { name: 'Shivan Dragon', who: 'p', creature: true }], ['d', { name: 'White Knight', who: 'o', creature: true }],
      ['e', { name: 'Holy Armor', who: 'o', creature: false }],
    ]);
    const lines = duelLog([
      { type: 'attack', iids: ['a', 'b', 'c'] },
      { type: 'cast', item: { card: { iid: 'e', name: 'Holy Armor' }, who: 'o', targets: ['d'], x: null, ability: false, trigger: null } },
      { type: 'draw', who: 'p', iid: 'c', card: { name: 'Shivan Dragon' }, from: 'lib', searched: true },
      { type: 'leave', left: [{ iid: 'e', who: 'o', to: 'gy' }, { iid: 'd', who: 'o', to: 'hand' }] },
      { type: 'over', winner: 'p' },
    ], cards, { winner: 'p', reason: 'o drew from empty library' });
    expect(texts(lines)).toEqual([
      'You attack with Grizzly Bears (2) and Shivan Dragon.',
      'Your opponent casts Holy Armor, on their White Knight.',
      'You take Shivan Dragon from your library.',
      "Your opponent's Holy Armor goes to the graveyard.",
      "Your opponent's White Knight goes back to the hand.",
      'Your opponent has no card left to draw. You win.',
    ]);
  });
});

describe('@engine Castle rule', () => {
  it('is in the view, and only when there is one', () => {
    expect(begin().view.rule).toBeNull();
    const { name, desc } = CASTLE_MODIFIERS.R;
    expect(begin({ castleMod: CASTLE_MODIFIERS.R }).view.rule).toEqual({ name, text: desc });
  });
});

describe('@engine Giving up', () => {
  it('loses the duel at a decision, and leaves nothing to do', () => {
    begin({ ante: true });
    untilAsked();
    const step = act({ type: 'forfeit' });
    expect(step.waiting).toEqual({ kind: 'over' });
    expect(step.view.winner).toBe('o');
    expect(step.events).toEqual([{ type: 'over', winner: 'o' }]);
    expect(texts(step.log)).toEqual(['You give up.', 'You lose.']);
    expect(parse(flow.next()).waiting.kind).toBe('over');
    expect(() => act({ type: 'keep' })).toThrow('over');
    expect(() => act({ type: 'forfeit' })).toThrow('over');
  });

  it('is possible while nobody asks anything, and the next duel is a new one', () => {
    begin();
    untilAsked();
    act({ type: 'keep' });
    expect(act({ type: 'forfeit' }).view.winner).toBe('o');
    expect(begin().view.winner).toBeNull();
    expect(untilAsked().waiting.kind).toBe('mulligan');
  });
});
