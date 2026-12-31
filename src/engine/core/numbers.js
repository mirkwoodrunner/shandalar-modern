// src/engine/core/numbers.js
// The numbers and signs in a card's text that Negate, Numerical Hack and Some Enchanted Evening can change.
// Part of DuelCore. See docs/SYSTEMS.md S37.
//
// A number can only change if the engine reads it from the card's data, so a place is a number in the text
// together with the field that holds it. What is in the text but not found in the data stays as printed.

import { CARD_NUMBERS } from '../../data/cardNumbers.js';

/** The number at place `i` of this card's table, or the printed one if nothing has changed it. */
export const numberOn = (card, i, printed) => card?.nums?.[i] ?? printed;
/** The same for an Aura called `name`, read from the record on its host. */
export const auraNumber = (host, name, i, printed) => numberOn(host?.enchantments?.find(e => e.name === name)?.cardData, i, printed);
/** The same for a power and toughness pair. */
export const pairOn = (card, i, power, toughness) => card?.pairs?.[i] ?? { power, toughness };

/** The card with the numbers of its table on it, if it has one. */
function withNumbers(card) {
  const listed = CARD_NUMBERS[card.id];
  if (!listed) return card;
  return { ...card, ...(listed.nums && { nums: card.nums ?? listed.nums }), ...(listed.pairs && { pairs: card.pairs ?? listed.pairs }) };
}

const WORDS = ['zero','one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

// A mana symbol, a power/toughness pair, or a number. Mana symbols are matched only to be passed over.
const TOKEN = new RegExp(String.raw`\{[^}]*\}|([+-](?:\d+|X))\/([+-](?:\d+|X))|\b(\d+|${WORDS.slice(1).join('|')})\b`, 'gi');

const at = (card, path) => path.reduce((value, key) => value?.[key], card);

/** `card` with `value` at `path`. Only the objects on the way are copied. */
function put(card, [key, ...rest], value) {
  const next = Array.isArray(card) ? [...card] : { ...card };
  next[key] = rest.length ? put(card[key], rest, value) : value;
  return next;
}

/** Where a card may keep a power and a toughness. A missing one of the two is 0. */
function pairFields(card) {
  const steps = (list, path) => (list ?? []).map((step, i) => (step.op === 'pump' ? [...path, i] : null)).filter(Boolean);
  return [
    ['mod'], ['mod', 'boostsGoblins'], ['activated'],
    ...(card.activatedAbilities ?? []).map((_, i) => ['activatedAbilities', i, 'by']),
    ...steps(card.steps, ['steps']), ...steps(card.activated?.steps, ['activated', 'steps']),
  ].filter(path => { const held = at(card, path); return held && (held.power || held.toughness); });
}

/** Where a script keeps a plain number. */
const amountFields = card => [[card.steps, ['steps']], [card.activated?.steps, ['activated', 'steps']]]
  .flatMap(([list, path]) => (list ?? []).flatMap((step, i) => ['amount', 'count'].filter(key => typeof step[key] === 'number').map(key => [...path, i, key])));

/**
 * The numbers in the text: { index, text, parts: [{ value, path, part }] }. A number that the data doesn't
 * hold has a part without a path.
 */
function numbersIn(card) {
  const pairs = pairFields(card);
  const amounts = amountFields(card);
  const claim = (list, fits) => { const i = list.findIndex(fits); return i < 0 ? null : list.splice(i, 1)[0]; };
  // Which plain number and which pair of the text this is, as the card's table counts them.
  let plains = 0, paired = 0;
  return [...(card.text ?? '').matchAll(TOKEN)].flatMap(match => {
    const [text, power, toughness, plain] = match;
    if (plain) {
      const k = plains++;
      // `false` in a table: a word that is no number of the effect, as in "choose one", or reminder text.
      const value = card.nums?.[k] === false ? null : /\d/.test(plain) ? Number(plain) : WORDS.indexOf(plain.toLowerCase());
      const path = card.nums?.[k] === value ? ['nums', k] : claim(amounts, held => at(card, held) === value);
      return [{ index: match.index, text, parts: [{ value, path }] }];
    }
    if (!power) return [];
    const values = [power, toughness].map(x => (/X/i.test(x) ? null : Number(x)));
    const k = paired++;
    const path = values.includes(null) ? null
      : card.pairs?.[k] ? ['pairs', k]
      : claim(pairs, p => (at(card, p).power ?? 0) === values[0] && (at(card, p).toughness ?? 0) === values[1]);
    return [{ index: match.index, text, parts: values.map((value, i) => ({ value, path: path && [...path, ['power', 'toughness'][i]] })) }];
  });
}

/** How a number is written where `was` stood. A zero keeps its sign. */
function written(value, was) {
  if (/^[+-]/.test(was)) return `${value < 0 || (value === 0 && was[0] === '-') ? '-' : '+'}${Math.abs(value)}`;
  if (/\d/.test(was) || value >= WORDS.length) return String(value);
  return was[0] === was[0].toUpperCase() ? WORDS[value][0].toUpperCase() + WORDS[value].slice(1) : WORDS[value];
}

/** The card with each held number replaced by `change(part, token number, part number)`, or null if none changes. */
function rewrite(card, change) {
  const held = withNumbers(card);
  let next = held;
  let text = card.text ?? '';
  const numbers = numbersIn(held);
  for (let n = numbers.length - 1; n >= 0; n--) {
    const { index, text: was, parts } = numbers[n];
    const shown = was.split('/');
    parts.forEach((part, i) => {
      if (!part.path) return;
      const value = change(part, n, i);
      if (value === part.value) return;
      next = put(next, part.path, value);
      shown[i] = written(value, shown[i]);
    });
    text = text.slice(0, index) + shown.join('/') + text.slice(index + was.length);
  }
  return next === held ? null : { ...next, text };
}

/**
 * What Negate ('sign') or Numerical Hack ('raise') can change on this card: { id, kind, from, to, label }.
 * Raising changes every copy of one number, so it is offered only if the engine reads them all.
 */
export function numberPlaces(card, change) {
  const numbers = numbersIn(withNumbers(card));
  if (change === 'sign') {
    return numbers.flatMap(({ text, parts }, n) => parts.flatMap(({ value, path }, i) => {
      // Only a number that is written with a sign has one to swap.
      if (!path || !value || !/^[+-]/.test(text.split('/')[i])) return [];
      const from = written(value, text.split('/')[i]);
      const to = `${value < 0 ? '+' : '-'}${Math.abs(value)}`;
      return [{ id: `sign:${n}:${i}`, kind: 'number', from, to, label: `${from} in ${text} (${i ? 'toughness' : 'power'})` }];
    }));
  }
  const parts = numbers.flatMap(number => number.parts);
  const values = [...new Set(parts.filter(p => p.path).map(p => Math.abs(p.value)))];
  return values.filter(v => parts.every(p => p.path || p.value === null || Math.abs(p.value) !== v))
    .map(v => ({ id: `raise:${v}`, kind: 'number', from: String(v), to: String(v + 1), label: `Every ${v}` }));
}

/**
 * The card with the place `id` changed, or null if it has no such place. `shown` is the card that the place was chosen
 * on, if that isn't this one: the same text with other numbers.
 */
export function changeNumber(card, id, shown = card) {
  const [change, a, b] = id.split(':');
  if (change === 'sign') return rewrite(card, (part, n, i) => (n === Number(a) && i === Number(b) ? -part.value : part.value));
  const chosen = numbersIn(withNumbers(shown));
  const down = value => value < 0 || Object.is(value, -0);
  return rewrite(card, (part, n, i) => (Math.abs(chosen[n].parts[i].value) === Number(a) ? part.value + (down(part.value) ? -1 : 1) : part.value));
}

/** The card with every number that the engine reads doubled, or null if it reads none. */
export const doubledNumbers = card => rewrite(card, part => part.value * 2);

// -- On the battlefield ---------------------------------------------------------

// What a rewrite can touch.
const FIELDS = ['text', 'mod', 'steps', 'activated', 'activatedAbilities', 'nums', 'pairs'];
const fieldsOf = card => Object.fromEntries(FIELDS.map(field => [field, card[field]]));

/** The Aura's numbers on the record that its host keeps. What else happened to the record's `mod` stays. */
function recordFor(record, aura) {
  const numbers = Object.fromEntries(['power', 'toughness', 'boostsGoblins'].filter(key => aura.mod?.[key] !== undefined).map(key => [key, aura.mod[key]]));
  return { ...record, mod: { ...record.mod, ...numbers }, cardData: { ...record.cardData, ...fieldsOf(aura) } };
}

/** `permanent` in the place of the one with its iid, also on the record of its host if it is an Aura. */
export function rewritten(state, permanent) {
  const side = w => ({ ...state[w], bf: state[w].bf.map(c => {
    const next = c.iid === permanent.iid ? permanent : c;
    if (!next.enchantments?.some(e => e.iid === permanent.iid)) return next;
    return { ...next, enchantments: next.enchantments.map(e => (e.iid === permanent.iid ? recordFor(e, permanent) : e)) };
  }) });
  return { ...state, p: side('p'), o: side('o') };
}

/** As it was before Some Enchanted Evening doubled it. */
export function undoubled(card) {
  if (!card.evening) return card;
  const { evening, printedWords, ...rest } = card;
  return { ...rest, ...evening.was, ...(evening.printed && { printedWords: evening.printed }) };
}

// `printedWords` is what a card goes back to when it leaves the battlefield.
function doubledPermanent(card) {
  const twice = doubledNumbers(card);
  if (!twice) return null;
  const was = fieldsOf(card);
  return { ...twice, evening: { was, printed: card.printedWords }, printedWords: { ...was, evening: undefined, ...card.printedWords } };
}

/**
 * A doubled card after a later change to its text: `now` is how it reads, and `plain` how it reads once the Evening
 * is gone. The change isn't doubled, because it came after.
 */
export const changedInTheEvening = (now, plain) => ({ ...(doubledPermanent(plain) ?? plain), ...fieldsOf(now) });

/** Some Enchanted Evening: while one is out, the numbers of every enchantment are double, and only once. */
export function eveningFalls(state) {
  const all = [...state.p.bf, ...state.o.bf];
  const out = all.some(c => c.id === 'some_enchanted_evening' && !c.abilitiesLost);
  if (!out && !all.some(c => c.evening)) return state;
  let next = state;
  for (const card of all) {
    if (!/Enchantment/.test(card.type ?? '')) continue;
    const now = out ? !card.evening && doubledPermanent(card) : card.evening && undoubled(card);
    if (now) next = rewritten(next, now);
  }
  return next;
}
