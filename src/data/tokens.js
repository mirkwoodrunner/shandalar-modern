// src/data/tokens.js
// Token creature/permanent templates -- separate from CARD_DB (per SYSTEMS.md
// token-creation section) so token definitions never leak into deckbuilding,
// binder, or card-search UIs that enumerate CARD_DB. Tokens are never cast and
// carry no cost/cmc/rarity fields.
//
// DuelCore.js instantiates these into gameplay objects via makeTokenInstance().

import KEYWORDS from './keywords.js';

export const TOKEN_DB = [
  // Rukh Egg: "create a 4/4 red Bird creature token with flying at the
  // beginning of the next end step."
  // Adapted from Card-Forge/forge (r/rukh_egg.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  {
    tokenId: "bird_rukh",
    name: "Bird",
    type: "Creature",
    subtype: "Bird",
    power: 4,
    toughness: 4,
    color: "R",
    keywords: [KEYWORDS.FLYING.id],
  },
  // Serpent Generator: "Create a 1/1 colorless Snake artifact creature token.
  // It has 'Whenever this creature deals damage to a player, that player gets
  // a poison counter.'"
  // Adapted from Card-Forge/forge (s/serpent_generator.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  {
    tokenId: "snake_poison",
    name: "Snake",
    type: "Artifact Creature",
    subtype: "Snake",
    power: 1,
    toughness: 1,
    color: "",
    keywords: [],
    triggeredAbilities: [
      { id: "snake_poison_dmg", trigger: { event: "ON_DAMAGE_DEALT" }, condition: { type: "selfIsDamageSourceToPlayer" }, effect: { type: "grantPoisonCounters", amount: 1 } },
    ],
  },
  // Tetravus: "create that many 1/1 colorless Tetravite artifact creature
  // tokens. They each have flying and 'This token can't be enchanted.'"
  // cantBeEnchanted is data-only (unenforced), matching the existing
  // unenforced consecrate_land noOtherAuras convention in cards.js.
  // Adapted from Card-Forge/forge (t/tetravus.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  {
    tokenId: "tetravite",
    name: "Tetravite",
    type: "Artifact Creature",
    subtype: "Tetravite",
    power: 1,
    toughness: 1,
    color: "",
    keywords: [KEYWORDS.FLYING.id],
    cantBeEnchanted: true,
  },
  // The Hive: "Create a 1/1 colorless Insect artifact creature token with
  // flying named Wasp."
  // Adapted from Card-Forge/forge (t/the_hive.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  {
    tokenId: "wasp",
    name: "Wasp",
    type: "Artifact Creature",
    subtype: "Insect",
    power: 1,
    toughness: 1,
    color: "",
    keywords: [KEYWORDS.FLYING.id],
  },
  // Hazezon Tamar: "create X 1/1 red, green, and white Sand Warrior creature
  // tokens at the beginning of your next upkeep."
  // Adapted from Card-Forge/forge (h/hazezon_tamar.txt), GPL-3.0. See THIRD_PARTY_NOTICES.md.
  {
    tokenId: "sand_warrior",
    name: "Sand Warrior",
    type: "Creature",
    subtype: "Warrior",
    power: 1,
    toughness: 1,
    color: "RGW",
    keywords: [],
  },
  // Boris Devilboon: "Create a 1/1 black and red Demon creature token named
  // Minor Demon."
  {
    tokenId: "minor_demon",
    name: "Minor Demon",
    type: "Creature",
    subtype: "Demon",
    power: 1,
    toughness: 1,
    color: "BR",
    keywords: [],
  },
  // Bottle of Suleiman: "create a 5/5 colorless Djinn artifact creature token with flying."
  {
    tokenId: "djinn_suleiman",
    name: "Djinn",
    type: "Artifact Creature",
    subtype: "Djinn",
    power: 5,
    toughness: 5,
    color: "",
    keywords: [KEYWORDS.FLYING.id],
  },
  // Necropolis of Azar: "a black creature with a random power and toughness, each no less
  // than 1 and no greater than 3, that has swampwalk." DuelCore picks the size.
  {
    tokenId: "spawn_of_azar",
    name: "Spawn of Azar",
    type: "Creature",
    subtype: "Spawn",
    power: 1,
    toughness: 1,
    color: "B",
    keywords: [KEYWORDS.SWAMPWALK.id],
  },
  // Stangg: "create Stangg Twin, a legendary 3/4 red and green Human Warrior creature token." DuelCore ties the two together.
  {
    tokenId: "stangg_twin",
    name: "Stangg Twin",
    type: "Legendary Creature",
    subtype: "Human Warrior",
    power: 3,
    toughness: 4,
    color: "RG",
    keywords: [],
  },
  // Ophion: "its controller creates a 2/2 black Zombie creature token."
  {
    tokenId: "ophion_zombie",
    name: "Zombie",
    type: "Creature",
    subtype: "Zombie",
    power: 2,
    toughness: 2,
    color: "B",
    keywords: [],
  },
  // Waylay: "Create three 2/2 white Knight creature tokens."
  {
    tokenId: "waylay_knight",
    name: "Knight",
    type: "Creature",
    subtype: "Knight",
    power: 2,
    toughness: 2,
    color: "W",
    keywords: [],
  },
  // Master of the Hunt: "Create a 1/1 green Wolf creature token named Wolves of the Hunt." See bandsWithOther in DuelCore.
  {
    tokenId: "wolves_of_the_hunt",
    name: "Wolves of the Hunt",
    type: "Creature",
    subtype: "Wolf",
    power: 1,
    toughness: 1,
    color: "G",
    keywords: [],
    bandsWithOther: "wolves",
    text: "Bands with other creatures named Wolves of the Hunt.",
  },
  // The Hill
  {
    tokenId: "ant",
    name: "Ant",
    type: "Artifact Creature",
    subtype: "Insect",
    power: 1,
    toughness: 1,
    color: "",
    keywords: [],
  },
  // Pegasus Refuge
  { tokenId: "pegasus", name: "Pegasus", type: "Creature", subtype: "Pegasus", power: 1, toughness: 1, color: "W", keywords: [KEYWORDS.FLYING.id] },
  // Spirit Mirror
  { tokenId: "reflection", name: "Reflection", type: "Creature", subtype: "Reflection", power: 2, toughness: 2, color: "W", keywords: [] },
  // Sarcomancy
  { tokenId: "zombie", name: "Zombie", type: "Creature", subtype: "Zombie", power: 2, toughness: 2, color: "B", keywords: [] },
  // Lab Rats
  { tokenId: "rat", name: "Rat", type: "Creature", subtype: "Rat", power: 1, toughness: 1, color: "B", keywords: [] },
  // Mogg Infestation
  { tokenId: "goblin", name: "Goblin", type: "Creature", subtype: "Goblin", power: 1, toughness: 1, color: "R", keywords: [] },
  // Mongrel Pack
  { tokenId: "dog", name: "Dog", type: "Creature", subtype: "Dog", power: 1, toughness: 1, color: "G", keywords: [] },
  // Hornet Cannon
  { tokenId: "hornet", name: "Hornet", type: "Artifact Creature", subtype: "Insect", power: 1, toughness: 1, color: "", keywords: [KEYWORDS.FLYING.id, KEYWORDS.HASTE.id] },
  // Echo Chamber's copy takes everything from the creature that it copies. Volrath's Laboratory gives its token a color and a type.
  { tokenId: "echo", name: "Copy", type: "Creature", power: 0, toughness: 0, color: "", keywords: [] },
  { tokenId: "gnome", name: "Gnome", type: "Artifact Creature", subtype: "Gnome", power: 1, toughness: 1, color: "", keywords: [] },
  { tokenId: "phyrexian_minion", name: "Phyrexian Minion", type: "Creature", subtype: "Minion", power: 0, toughness: 0, color: "B", keywords: [] },
  { tokenId: "specimen", name: "Specimen", type: "Creature", power: 2, toughness: 2, color: "", keywords: [] },
  // Keeper of the Beasts
  { tokenId: "beast", name: "Beast", type: "Creature", subtype: "Beast", power: 2, toughness: 2, color: "G", keywords: [] },
  { tokenId: "urza_beast", name: "Beast", type: "Creature", subtype: "Beast", power: 3, toughness: 3, color: "G", keywords: [] },
  // Tooth and Claw
  { tokenId: "carnivore", name: "Carnivore", type: "Creature", subtype: "Beast", power: 3, toughness: 1, color: "R", keywords: [] },
  // Field of Souls
  { tokenId: "spirit", name: "Spirit", type: "Creature", subtype: "Spirit", power: 1, toughness: 1, color: "W", keywords: [KEYWORDS.FLYING.id] },
  // Verdant Force
  { tokenId: "saproling", name: "Saproling", type: "Creature", subtype: "Saproling", power: 1, toughness: 1, color: "G", keywords: [] },
  // Sliver Queen, Spike Breeder, Thopter Squadron
  { tokenId: "sliver", name: "Sliver", type: "Creature", subtype: "Sliver", power: 1, toughness: 1, color: "", keywords: [] },
  { tokenId: "spike", name: "Spike", type: "Creature", subtype: "Spike", power: 1, toughness: 1, color: "G", keywords: [] },
  { tokenId: "thopter", name: "Thopter", type: "Artifact Creature", subtype: "Thopter", power: 1, toughness: 1, color: "", keywords: [KEYWORDS.FLYING.id] },
  // Deranged Hermit
  { tokenId: "squirrel", name: "Squirrel", type: "Creature", subtype: "Squirrel", power: 1, toughness: 1, color: "G", keywords: [] },
  // Not a token: what a creature card looks like that Illusionary Mask hides. See castMasked in DuelCore.
  {
    tokenId: "face_down",
    name: "Face-Down Creature",
    type: "Creature",
    subtype: "",
    power: 2,
    toughness: 2,
    color: "",
    keywords: [],
  },
];
