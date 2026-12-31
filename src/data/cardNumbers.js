// src/data/cardNumbers.js
// Numbers of card texts that the engine reads from here, so that Negate, Numerical Hack and Some Enchanted
// Evening can change them (SYSTEMS Section 37). A card not listed, or a null, stays as printed.
//
// `pairs` lines up with the power/toughness pairs of the text, `nums` with its other numbers and number words,
// each in the order they stand there. `false` marks a word that is no number of the effect. List a number only
// once the engine reads it with numberOn or pairOn.

const pairs = (...list) => ({ pairs: list.map(([power, toughness]) => ({ power, toughness })) });
const nums = (...list) => ({ nums: list });

export const CARD_NUMBERS = {
  // Static bonuses and sizes (layers.js)
  angelic_voices: pairs([1, 1]),
  animate_lands: nums(1, 2),
  castle: pairs([0, 2]),
  fortified_area: pairs([1, 0]),
  hanging_vines: pairs([-2, 0]),
  incessant_tomtoms: pairs([-1, -1]),
  jihad: pairs([2, 1]),
  living_lands: nums(1, 1),
  living_plane: nums(1, 1),
  lunacy: pairs([-1, -1], [1, 1], [3, 2], [1, 1]),
  orcish_oriflamme: pairs([1, 0]),
  simplicity: nums(2, 2),
  // Damage and life
  artifact_possession: nums(2),
  cursed_land: nums(1),
  curse_artifact: nums(2),
  erosion: nums(1),
  farmstead: nums(1),
  fasting: nums(5, 2),
  feedback: nums(1),
  haunting_wind: nums(1),
  health: nums(1),
  lifeblood: nums(1),
  lifetap: nums(1),
  living_artifact: nums(1),
  manabarbs: nums(1),
  manaddiction: nums(4, false, false),
  power_leak: nums(2),
  powerleech: nums(1),
  psychic_venom: nums(2),
  punishment: nums(4, false, false, false, false),
  relic_bind: nums(false, 1, 1),
  season_of_the_witch: nums(2),
  spiritual_sanctuary: nums(1),
  storm_world: nums(4),
  wanderlust: nums(1),
  warp_artifact: nums(1),
  white_doom: nums(1, 1),
};
