// src/session/duelLog.js
// Says in words what happened in a duel, for a player to look back at.
//
// It reads the events of duelView.js, not DuelCore's own log: that one is
// written for debugging, and it is short. An event never holds more than the
// player may see, so neither does a line made from it.

const OTHER = { p: 'o', o: 'p' };
const PLAYER = { p: 'you', o: 'your opponent' };
const WHOSE = { p: 'your', o: "your opponent's" };

const sentence = text => `${text[0].toUpperCase()}${text.slice(1)}.`;
/** you draw, but your opponent draws. */
const does = (who, verb) => `${PLAYER[who]} ${who === 'p' ? verb : `${verb}s`}`;

/** Forest (2), Grizzly Bears and Shivan Dragon */
function listed(names) {
  const counts = new Map();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  const all = [...counts].map(([name, n]) => (n > 1 ? `${name} (${n})` : name));
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0];
}

export const turnHeading = (turn, who) => ({ who, text: `Turn ${turn}, ${who === 'p' ? 'player' : 'opponent'}`, heading: true });

function endOf({ winner, reason = '' }) {
  if (!OTHER[winner]) return 'the duel is a draw';
  const loser = OTHER[winner];
  const why = /empty library/.test(reason) ? `${loser === 'p' ? 'you have' : 'your opponent has'} no card left to draw. `
    : /poison/i.test(reason) ? `${loser === 'p' ? 'you have' : 'your opponent has'} too much poison. ` : '';
  const end = winner === 'p' ? 'you win' : 'you lose';
  return why ? `${why}${end[0].toUpperCase()}${end.slice(1)}` : end;
}

/**
 * The lines for these events, as { who, text, heading? }. Who is whose doing it was.
 * @param cards every card seen so far by iid, as { name, who, creature }
 * @param over DuelCore's { winner, reason }, once the duel has ended
 */
export function duelLog(events, cards, over = null) {
  const lines = [];
  const add = (who, text) => lines.push({ who, text: sentence(text) });
  const name = iid => cards.get(iid)?.name ?? 'something';
  const owner = iid => cards.get(iid)?.who ?? 'o';
  const thing = iid => (iid in PLAYER ? PLAYER[iid] : cards.has(iid) ? `${WHOSE[owner(iid)]} ${name(iid)}` : 'something');

  /** A target, as whoever aims at it would call it. */
  const aimedAt = (iid, by) => (iid === by ? (by === 'p' ? 'yourself' : 'themselves')
    : !(iid in PLAYER) && by === 'o' && owner(iid) === 'o' ? `their ${name(iid)}` : thing(iid));

  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    switch (e.type) {
      case 'turn': lines.push(turnHeading(e.turn, e.who)); break;
      case 'ante': add(e.who, `${does(e.who, 'stake')} ${e.card.name}`); break;
      case 'draw': {
        const same = [];
        for (; events[i]?.type === 'draw' && events[i].who === e.who && events[i].from === e.from; i++) same.push(events[i]);
        i -= 1;
        // A permanent that goes back has already been said to.
        if (e.from === 'bf') break;
        if (e.from !== 'lib') {
          // Out in the open until now, or out of the hand of the other, who knows it.
          for (const d of same) add(e.who, `${e.who === 'p' || e.from ? name(d.iid) : 'a card'} goes to ${WHOSE[e.who]} hand`);
          break;
        }
        const what = e.who === 'p' ? listed(same.map(d => d.card.name)) : same.length > 1 ? `${same.length} cards` : 'a card';
        add(e.who, e.searched ? `${does(e.who, 'take')} ${what} from ${WHOSE[e.who]} library` : `${does(e.who, 'draw')} ${what}`);
        break;
      }
      case 'land': add(e.who, `${does(e.who, 'play')} ${e.card.name}`); break;
      case 'enter': add(e.who, `${e.card.name} enters the battlefield on ${WHOSE[e.who]} side`); break;
      case 'cast': {
        const { item } = e;
        // The text of a trigger is a sentence of its own.
        if (item.trigger) { lines.push({ who: item.who, text: `${sentence(`${WHOSE[item.who]} ${item.card.name}`).slice(0, -1)}: ${item.trigger}` }); break; }
        const targets = item.targets.filter(t => t !== item.card.iid && (t in PLAYER || cards.has(t)));
        add(item.who, `${does(item.who, item.ability ? 'use' : 'cast')} ${item.card.name}${item.x == null ? '' : `, X is ${item.x}`}${targets.length ? `, on ${targets.map(t => aimedAt(t, item.who)).join(' and ')}` : ''}`);
        break;
      }
      case 'countered': add(OTHER[e.item.who], `${WHOSE[e.item.who]} ${e.item.card.name} is countered`); break;
      case 'attack': add(owner(e.iids[0]), `${does(owner(e.iids[0]), 'attack')} with ${listed(e.iids.map(name))}`); break;
      case 'block': for (const [blocker, attacker] of Object.entries(e.blocks)) add(owner(blocker), `${thing(blocker)} blocks ${attacker.map(thing).join(' and ')}`); break;
      case 'hit':
        if (e.source && cards.has(e.source)) add(owner(e.source), `${thing(e.source)} deals ${e.amount} damage to ${thing(e.target)}`);
        else add(e.target in PLAYER ? e.target : owner(e.target), `${e.target === 'p' ? 'you take' : `${thing(e.target)} takes`} ${e.amount} damage`);
        break;
      case 'life': add(e.who, `${e.who === 'p' ? 'you go' : 'your opponent goes'} from ${e.was} to ${e.now} life`); break;
      case 'transform': add(e.card.controller, `${e.card.other.name} becomes ${e.card.name}`); break;
      case 'control': add(e.who, `${does(e.who, 'take')} control of ${name(e.iid)}`); break;
      case 'leave':
        for (const { iid, who, to } of e.left) {
          const card = `${WHOSE[who]} ${name(iid)}`;
          add(who, to === 'gy' ? (cards.get(iid)?.creature ? `${card} dies` : `${card} goes to the graveyard`)
            : to === 'exile' ? `${card} is exiled`
              : to === 'hand' ? `${card} goes back to the hand`
                : to === 'lib' ? `${card} goes into the library` : `${card} is gone`);
        }
        break;
      case 'mill': add(e.who, `${listed(e.cards.map(c => c.name))} ${e.cards.length > 1 ? 'go' : 'goes'} from ${WHOSE[e.who]} library ${e.to === 'gy' ? 'to the graveyard' : 'into exile'}`); break;
      case 'discard': add(e.who, `${does(e.who, 'discard')} ${listed(e.cards.map(c => c.name))}`); break;
      // Shahrazad: with a winner, it has just ended.
      case 'subgame':
        lines.push({ who: 'p', text: !e.winner ? 'A subgame begins.' : e.winner === 'draw' ? 'The subgame is a draw.'
          : `${sentence(`${does(e.winner, 'win')} the subgame`)}` });
        break;
      case 'over': add(OTHER[e.winner] ? e.winner : 'p', endOf(over ?? e)); break;
    }
  }
  return lines;
}
