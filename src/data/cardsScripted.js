// src/data/cardsScripted.js
// Premodern cards whose rules are all in their data (docs/SYSTEMS.md S36): the pilot of the card scripts.
// Texts are Scryfall's, as in cardsPremodern.js. No card set deals them yet.

import KEYWORDS from './keywords.js';
import { CARD_DB_TEMPEST } from './cardsTempest.js';
import { CARD_DB_URZA } from './cardsUrza.js';

const card = c => ({ set: 'PREMODERN', keywords: [], ...c });
const onEntry = steps => ({ effect: 'script', steps });

/** The pilot cards, and the Premodern blocks that are being built. */
export const CARD_DB_SCRIPTED = [
  ...CARD_DB_TEMPEST,
  ...CARD_DB_URZA,
  card({ id: 'lightning_blast', name: 'Lightning Blast', type: 'Instant', color: 'R', cmc: 4, cost: '3R', rarity: 'C', text: 'Lightning Blast deals 4 damage to any target.',
    effect: 'script', aim: 'any', steps: [{ op: 'damage', to: 'target', amount: 4 }] }),
  card({ id: 'winters_grasp', name: "Winter's Grasp", type: 'Sorcery', color: 'G', cmc: 3, cost: '1GG', rarity: 'U', text: 'Destroy target land.',
    effect: 'script', aim: 'land', steps: [{ op: 'destroy', to: 'target' }] }),
  card({ id: 'needle_storm', name: 'Needle Storm', type: 'Sorcery', color: 'G', cmc: 3, cost: '2G', rarity: 'U', text: 'Needle Storm deals 4 damage to each creature with flying.',
    effect: 'script', steps: [{ op: 'damage', to: { each: 'creature', keyword: KEYWORDS.FLYING.id }, amount: 4 }] }),

  card({ id: 'bottle_gnomes', name: 'Bottle Gnomes', type: 'Artifact Creature', subtype: 'Gnome', color: '', cmc: 3, cost: '3', power: 1, toughness: 3, rarity: 'U', text: 'Sacrifice this creature: You gain 3 life.',
    activated: { cost: 'sac', effect: 'script', steps: [{ op: 'gainLife', amount: 3 }] } }),
  card({ id: 'mogg_fanatic', name: 'Mogg Fanatic', type: 'Creature', subtype: 'Goblin', color: 'R', cmc: 1, cost: 'R', power: 1, toughness: 1, rarity: 'C', text: 'Sacrifice this creature: It deals 1 damage to any target.',
    activated: { cost: 'sac', effect: 'script', aim: 'any', steps: [{ op: 'damage', to: 'target', amount: 1 }] } }),
  card({ id: 'flowstone_giant', name: 'Flowstone Giant', type: 'Creature', subtype: 'Giant', color: 'R', cmc: 4, cost: '2RR', power: 3, toughness: 3, rarity: 'C', text: '{R}: This creature gets +2/-2 until end of turn.',
    activated: { cost: 'R', effect: 'script', steps: [{ op: 'pump', to: 'self', power: 2, toughness: -2 }] } }),
  card({ id: 'pit_imp', name: 'Pit Imp', type: 'Creature', subtype: 'Imp', color: 'B', cmc: 1, cost: 'B', power: 0, toughness: 1, keywords: [KEYWORDS.FLYING.id], rarity: 'C', text: 'Flying\n{B}: This creature gets +1/+0 until end of turn. Activate no more than twice each turn.',
    activated: { cost: 'B', effect: 'script', usesEachTurn: 2, steps: [{ op: 'pump', to: 'self', power: 1 }] } }),
  card({ id: 'advance_scout', name: 'Advance Scout', type: 'Creature', subtype: 'Human Soldier Scout', color: 'W', cmc: 2, cost: '1W', power: 1, toughness: 1, keywords: [KEYWORDS.FIRST_STRIKE.id], rarity: 'C', text: 'First strike\n{W}: Target creature gains first strike until end of turn.',
    activated: { cost: 'W', effect: 'script', aim: 'creature', steps: [{ op: 'grantKeyword', to: 'target', keyword: KEYWORDS.FIRST_STRIKE.id }] } }),
  card({ id: 'energizer', name: 'Energizer', type: 'Artifact Creature', subtype: 'Juggernaut', color: '', cmc: 4, cost: '4', power: 2, toughness: 2, rarity: 'R', text: '{2}, {T}: Put a +1/+1 counter on this creature.',
    activated: { cost: '2,T', effect: 'script', steps: [{ op: 'addCounters', to: 'self', counter: 'P1P1', amount: 1 }] } }),

  card({ id: 'venerable_monk', name: 'Venerable Monk', type: 'Creature', subtype: 'Human Monk Cleric', color: 'W', cmc: 3, cost: '2W', power: 2, toughness: 2, rarity: 'C', text: 'When this creature enters, you gain 2 life.',
    ...onEntry([{ op: 'gainLife', amount: 2 }]) }),
  card({ id: 'kingfisher', name: 'Kingfisher', type: 'Creature', subtype: 'Bird', color: 'U', cmc: 4, cost: '3U', power: 2, toughness: 2, keywords: [KEYWORDS.FLYING.id], rarity: 'C', text: 'Flying\nWhen this creature dies, draw a card.',
    triggeredAbilities: [{ id: 'kingfisher_dies', trigger: { event: 'ON_PERMANENT_LEAVES_BF', scope: 'self' }, condition: { type: 'destinationIsGY' }, effect: { type: 'script', steps: [{ op: 'draw', amount: 1 }] } }] }),
];
