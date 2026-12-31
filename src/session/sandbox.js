// src/session/sandbox.js
// The sandbox: a duel that starts with the cards the player wants in hand, to try
// them out. The counterpart of ?duel=sandbox&cards=... in the web game (App.jsx).
//
// Its pages look like those of the campaign (campaign.js), so a host draws them
// with the same window. Nothing here outlives the program.

import { CARD_SETS } from '../data/cardSets.js';
import { COLOR_LAND } from '../data/difficulties.js';
import { unsupportedCards } from './cardSupport.js';
import { CARDS } from './cardPool.js';
import { aboutOf, stacks } from './campaignPlaces.js';
import { deckList } from './duelView.js';
import { usualDecks } from './rules.js';
import { TEST_DECKS } from './testDecks.js';

/** As many cards as a normal opening hand has. Lands to cast them come on top. */
export const MOST = 7;
/** How many cards a host should show at once. All of them would take gigabytes of pictures. */
const SHOWN = 40;

/** Basic lands to cast any one of these cards, by the web sandbox's count. */
export function landsFor(ids) {
  const most = {};
  let generic = 0;
  let main = null;
  for (const id of ids) {
    const cost = CARDS.get(id).cost ?? '';
    generic = Math.max(generic, parseInt(cost, 10) || 0);
    const count = {};
    for (const color of cost) if (COLOR_LAND[color]) count[color] = (count[color] ?? 0) + 1;
    for (const [color, n] of Object.entries(count)) most[color] = Math.max(most[color] ?? 0, n);
    main = Object.keys(count).reduce((a, b) => (count[b] > (count[a] ?? 0) ? b : a), null) ?? main;
  }
  return [...Object.entries(most).flatMap(([color, n]) => Array(n).fill(COLOR_LAND[color])), ...Array(generic).fill(COLOR_LAND[main ?? 'U'])];
}

const cards = n => `${n} ${n === 1 ? 'card' : 'cards'}`;

export function createSandbox() {
  /** One for each card set, as the player left it. */
  const tables = Object.fromEntries(Object.values(CARD_SETS).map(({ id, has }) => {
    const [deck, opponent] = usualDecks(id);
    // Every card of the set that a hosted duel can play, lands too. Ante cards only do anything when something is at stake.
    const poolWith = ante => [...CARDS.values()].filter(c => has(c) && !unsupportedCards([c], ante).length && (ante || !c.anteOnly));
    return [id, { hand: [], deck, opponent, ante: false, decks: deckList().filter(d => d.set === id), pools: { true: poolWith(true), false: poolWith(false) } }];
  }));
  let table = tables.CLASSIC;
  let page = 'table';
  let duel = null;
  let test = null;

  const nameOf = id => table.decks.find(d => d.id === id).name;

  const pickDeck = (which, title) => () => ({
    kind: 'decks', title, lines: [],
    choices: [
      ...table.decks.map(({ id, name, color }) => ({ id, label: name, color, off: id === table[which], do() { table[which] = id; page = 'table'; } })),
      { id: 'back', label: 'Back', tone: 'leave', do() { page = 'table'; } },
    ],
  });

  const duelOf = ({ deck, opponent, hand, foeHand }) => ({ playerArchetype: deck, opponent, ante: false, hand, ...(foeHand && { foeHand }) });
  const back = to => ({ id: 'back', label: 'Back', tone: 'leave', do() { page = to; } });

  const pages = {
    tests: () => ({
      kind: 'decks', title: 'Card tests', lines: [],
      choices: [...TEST_DECKS.map(t => ({ id: t.id, label: t.name, do() { test = t; page = 'test'; } })), back('table')],
    }),
    // What to look for, and the cards in question.
    test: () => ({
      kind: 'sandbox', title: test.name, most: SHOWN,
      lines: test.check,
      cards: stacks(test.hand.concat(test.foeHand ?? [])).map(({ card, copies }) => ({ id: `see:${card.id}`, card: card.id, copies, group: 'In this test', about: aboutOf(card), do() {} })),
      choices: [{ id: 'play', label: 'Play', tone: 'fight', do() { duel = duelOf(test); } }, back('tests')],
    }),
    deck: pickDeck('deck', 'Your deck'),
    opponent: pickDeck('opponent', 'Your opponent'),
    table() {
      const { hand, pools } = table;
      const lands = landsFor(hand);
      const full = hand.length >= MOST;
      return {
        kind: 'sandbox', title: 'Sandbox', most: SHOWN,
        lines: [
          `Pick up to ${MOST} cards for your opening hand.`,
          hand.length ? `${cards(hand.length)}, and ${lands.length === 1 ? '1 land' : `${lands.length} lands`} to cast them.` : 'You draw a normal hand if you pick none.',
        ],
        cards: [
          ...stacks(hand).map(({ card, copies }) => ({
            id: `out:${card.id}`, card: card.id, copies, group: 'Your hand', about: aboutOf(card), do() { hand.splice(hand.indexOf(card.id), 1); },
          })),
          ...pools[table.ante].map(card => ({ id: `in:${card.id}`, card: card.id, group: 'All cards', off: full, about: aboutOf(card), do() { hand.push(card.id); } })),
        ],
        choices: [
          { id: 'play', label: 'Play', tone: 'fight', do() {
            duel = { playerArchetype: table.deck, opponent: table.opponent, ante: table.ante, ...(hand.length && { hand: [...lands, ...hand] }) };
          } },
          { id: 'deck', label: `Deck: ${nameOf(table.deck)}`, do() { page = 'deck'; } },
          { id: 'opponent', label: `Against: ${nameOf(table.opponent)}`, do() { page = 'opponent'; } },
          { id: 'ante', label: table.ante ? 'Ante: Yes' : 'Ante: No', do() {
            table.ante = !table.ante;
            table.hand = hand.filter(id => pools[table.ante].includes(CARDS.get(id)));
          } },
          ...(TEST_DECKS.length ? [{ id: 'tests', label: 'Card tests', do() { page = 'tests'; } }] : []),
          { id: 'back', label: 'Back', tone: 'leave', do() { page = null; } },
        ],
      };
    },
  };

  /** { window, duel } as JSON. A duel is a setup without a seed or a ruleset. Neither of them means the player is done. */
  const result = () => JSON.stringify({ window: duel || !page ? null : pages[page](), duel });

  return {
    /** Opens the table for a card set (cardSets.js) as the player left it. */
    open(cards = 'CLASSIC') {
      if (!tables[cards]) throw new Error(`There is no card set ${cards}.`);
      table = tables[cards];
      page = 'table';
      duel = null;
      return result();
    },

    /** Answers the open page with the id of a choice or a card. */
    choose(id) {
      // `run:<test>` goes straight to a test's duel, for --test.
      if (id.startsWith('run:')) {
        const wanted = TEST_DECKS.find(t => `run:${t.id}` === id);
        if (!wanted) throw new Error(`No card test is called ${id.slice(4)}. There are: ${TEST_DECKS.map(t => t.id).join(', ')}.`);
        duel = duelOf(wanted);
        return result();
      }
      const { choices, cards: offered = [] } = pages[page]();
      const chosen = [...choices, ...offered].find(c => c.id === id && !c.off);
      if (!chosen) throw new Error(`Nothing called ${id} can be chosen now.`);
      chosen.do();
      return result();
    },
  };
}
