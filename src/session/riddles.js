// src/session/riddles.js
// The card questions that some dungeon guards ask instead of a duel: docs/SYSTEMS.md, Section 34.8.
// Every answer comes from the card data.

/** One out of list, taken out of it. */
const draw = (list, random) => list.splice(Math.floor(random() * list.length), 1)[0];

/** Cards that differ from each other in what key says about them, this many. */
function differing(cards, key, count, random) {
  const left = [...cards];
  const found = new Map();
  while (left.length && found.size < count) {
    const card = draw(left, random);
    if (!found.has(key(card))) found.set(key(card), card);
  }
  return [...found.values()];
}

const creatures = pool => pool.filter(c => c.type === 'Creature' && Number.isInteger(c.power) && Number.isInteger(c.toughness));
const flies = c => (c.keywords ?? []).includes('FLYING');

/** Each gets the cards to ask about and gives the question, the right answer and two wrong ones. */
const KINDS = [
  (pool, random) => {
    const spells = pool.filter(c => !c.type.includes('Land') && !String(c.cost).includes('X'));
    const three = differing(spells, c => c.cmc, 3, random);
    const [right, ...wrong] = three.sort((a, b) => b.cmc - a.cmc).map(c => c.name);
    return { question: 'Which of these costs the most mana to cast?', right, wrong };
  },
  (pool, random) => {
    const size = c => `${c.power}/${c.toughness}`;
    const [asked, ...others] = differing(creatures(pool), size, 3, random);
    return { question: `What are the power and toughness of ${asked.name}?`, right: size(asked), wrong: others.map(size) };
  },
  (pool, random) => {
    const all = creatures(pool);
    const right = draw(all.filter(flies), random).name;
    // A card that only gains flying now and then is nobody's wrong answer.
    const walkers = all.filter(c => !flies(c) && !/flying/i.test(c.text ?? ''));
    return { question: 'Which of these creatures has flying?', right, wrong: [draw(walkers, random).name, draw(walkers, random).name] };
  },
];

/** A question as plain data: { question, answers, right }. right is the place of the right answer. */
export function riddle(pool, random) {
  const { question, right, wrong } = KINDS[Math.floor(random() * KINDS.length)](pool, random);
  const answers = [...wrong];
  const place = Math.floor(random() * (answers.length + 1));
  answers.splice(place, 0, right);
  return { question, answers, right: place };
}
