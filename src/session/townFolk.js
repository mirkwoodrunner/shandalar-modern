// src/session/townFolk.js
// What the towns of the campaign tell about themselves, and who works there. Only words: nothing here
// changes a price, a die roll or the save. Everything goes by the town's name, so a town and its
// people stay the same for the whole campaign. docs/SYSTEMS.md, Section 34.6, has the rules.

import { MAGE_NAMES } from '../engine/MapGenerator.js';

/** One for every name the map maker can give a town. They must fit any land. */
export const HISTORY = {
  Ardestan: 'Ardestan was a garrison once. The soldiers left, the bakers stayed.',
  Veldatha: 'Two sisters founded Veldatha and never agreed on which of them.',
  Morheim: 'Every door in Morheim is painted, so that nobody comes home to the wrong one.',
  Caelthas: 'They ring a bell in Caelthas at noon, and argue about the hour until dusk.',
  Sunspire: 'The first light of the day falls on Sunspire. The people there will remind you.',
  Duskwall: 'Duskwall lights its lanterns early and puts them out late.',
  Greymere: 'Greymere pays its debts, and remembers yours.',
  Thornhaven: 'A hedge kept wolves out of Thornhaven for a century. Now it keeps goats in.',
  Ironwake: 'The old forge of Ironwake has gone cold twice. Both times the town rebuilt it.',
  Silverbend: 'No one has found silver in Silverbend. Everyone knows someone who nearly did.',
  Coldwater: 'The well of Coldwater has never run dry, not even in the year without rain.',
  Emberfield: 'Emberfield burned to the ground once. The feast of ashes is the best of the year.',
  Ashwood: 'The oldest house in Ashwood is built around a tree that refused to move.',
  Deepmoor: 'People in Deepmoor speak softly. The echoes there answer back.',
  Starfall: 'A stone fell from the sky here. It sits in the square, and children climb on it.',
  Crestholm: 'Crestholm has a mayor, a crown, and nobody who wants to wear it.',
  Mistpeak: 'On a clear day you can see far from Mistpeak. There were two last year.',
  Dawncroft: 'Dawncroft rises with the roosters and complains about them until noon.',
  Stonebridge: 'The bridge of Stonebridge is long gone. The toll keeper still has a job.',
  Oakhearth: 'In Oakhearth a stranger gets a chair by the fire before a question.',
  Wraithmoor: 'Wraithmoor has one ghost. It is polite, and it is behind with the rent.',
  Fenwick: 'Fenwick holds a market for everything lost. Look for your left glove there.',
  Brightwater: 'They say you can read by the light of the water in Brightwater.',
  Hollowmere: 'Under Hollowmere run cellars that nobody has walked to the end.',
  Ravenscar: 'The ravens of Ravenscar steal buttons, spoons and now and then a card.',
  Goldenvale: 'Goldenvale is proud of its honey, and its bees are proud of Goldenvale.',
  Thistledown: 'Weavers settled Thistledown. You can tell by the curtains.',
  Windmere: 'Hats do not last long in Windmere.',
  Blackfen: 'Strangers find Blackfen gloomy. Those who live there find strangers loud.',
  Amberfall: 'The leaves of Amberfall turn a week before all others, to be first.',
  Larkmere: 'The larks of Larkmere sing all night, and nobody there sleeps well.',
  Cinderford: 'Cinderford burned twice. They built it of stone the third time, mostly.',
  Highbarrow: 'Highbarrow stands on a grave mound. Whose, nobody cares to dig and see.',
  Saltmarsh: 'In Saltmarsh they pay in salt when coin runs short, and it often does.',
  Elderwick: 'The oldest woman in Elderwick is always the mayor, whether she likes it or not.',
  Frostgate: 'Frostgate has a gate and no wall. They ran out of stone, and then of interest.',
  Marrowfield: 'Nothing in Marrowfield grows small. The turnips are a worry.',
  'Sable Cross': 'Three roads meet at Sable Cross. People still argue about the fourth.',
  Kingsmead: 'A king slept one night in Kingsmead. They have talked of little else since.',
  Ambleside: 'Nobody in Ambleside hurries, and they will tell you so at length.',
  Nettlecombe: 'The nettles came first to Nettlecombe, and they have not given up.',
  Skyreach: 'Skyreach built a tower to touch the clouds. It is now a very tall barn.',
  Lowwater: 'Lowwater floods every spring, and every spring they are surprised.',
  Quillhaven: 'The scribes of Quillhaven will write any letter, and remember every one.',
};

const LANDS = {
  PLAINS: ['Carts creak in from the fields, and the mill turns all day.', 'Barley stands up to the last house.', 'The mill can be heard from every window.'],
  FOREST: ['The houses stand among the trees, and one of them in a tree.', 'It smells of resin and wood smoke.', 'Moss grows on every roof, and nobody minds.'],
  ISLAND: ['Gulls circle the lighthouse, and boats dry on the sand.', 'The walls are white from salt and lime.', 'You taste salt before you see the houses.'],
  SWAMP: ['Every house stands on stilts, for good reason.', 'Planks lead from door to door. Stay on them.', 'Frogs sing here from dusk to dawn.'],
  MOUNTAIN: ['Snow lies on the roofs, and the beacon burns at all hours.', 'The walls are thick, and the soup is thicker.', 'The air is thin, and the fires are warm.'],
};

const HELD = {
  W: "Delenia's banners hang straight, and so do the people's backs.",
  U: "Xylos's eyes are everywhere. Shutters close as you pass.",
  B: 'Since Mortis came, no one goes out after dark.',
  R: 'Karag took what he wanted and burned what he did not.',
  G: "Sylvara's vines have grown over every door.",
};

/** Who works where: their trade, the names there are, what they say, and what they say under a mage. */
const KEEPERS = {
  shop: {
    trade: 'shopkeeper', names: ['Aldric', 'Bram', 'Corvin', 'Dorrel', 'Emmer', 'Falk'],
    says: ['Fresh cards, straight from the caravan. Mostly.', 'Look all you like. Bent corners cost extra.', 'A good deck starts with a good shelf.', 'I sleep on the rares. Bad for my back, good for business.'],
    held: ['The good ones are gone. They took them.', 'Buy quickly. The guards count my customers.'],
  },
  sell: {
    trade: 'shopkeeper',
    says: ['Let me see what you have got there.', 'I pay fair. Ask anyone I have paid.', 'Every card finds a home. Some take longer.'],
    held: ['I can still pay you, but quietly.'],
  },
  inn: {
    trade: 'innkeeper', names: ['Hild', 'Marta', 'Rosalind', 'Tilda', 'Wenna', 'Ysolde'],
    says: ['The stew is hot and the beds are dry.', 'Boots off, please. I scrubbed that floor.', 'You look like three days of road. Sit down.', 'First the bread, then the stories.'],
    held: ['Sit in the back. The guards drink in the front.', 'I water their beer, not yours.'],
  },
  sage: {
    trade: 'sage', names: ['Iseult', 'Maelis', 'Orsolya', 'Sibyl', 'Thessaly', 'Ulrike'],
    says: ['You were expected. A little earlier, to be honest.', 'Old maps lie less than young heroes.', 'The stars told me your name. They mumble.', 'Ask. The wrong question also teaches you something.'],
    held: [],
  },
  market: {
    trade: 'dealer', names: ['Nobody', 'Whisper', 'Magpie', 'Cousin Jory', 'Quill', 'Ash'],
    says: ["Don't ask where these came from.", 'You never saw me. I never saw you. Well?', 'It fell off a wagon. The wagon was moving.', 'Keep your hood up and your purse open.'],
    held: ['Mages come and go. I stay.'],
  },
  gems: {
    trade: 'gem trader', names: ['Balthasar', 'Celandine', 'Lazuli', 'Perrin', 'Rufino', 'Valentin'],
    says: ['I deal only in the rarest currency.', 'Gold is heavy and dull. Show me something that shines.', 'Hold it to the light. Now you understand me.'],
    held: ['Mages pay badly. You look better.'],
  },
  guild: {
    trade: 'guild master', names: ['Gerhold', 'Harrow', 'Konrad', 'Leofric', 'Osric', 'Sigmar'],
    says: ['There is work, if you can read and run.', 'The guild pays for deeds, not for tales of them.', 'Sign here. The blood stains are old.', 'Someone has to do it. I looked, and here you are.'],
    held: ['The guild still stands. Keep your voice down.'],
  },
};

/**
 * Who may be waiting at an inn. People with a trade of their own, and none of those who roam the land. They play decks
 * of the tier they are listed with.
 */
export const GUESTS = [
  { name: 'Night Watchman', deck: 'WHITE_WEENIE', tier: 2, color: 'W', says: 'My shift is over and my cards are not.' },
  { name: 'Huntress', deck: 'GREEN_STOMPY', tier: 2, color: 'G', says: 'The forest is patient. I am not, so sit down.' },
  { name: 'Sea Captain', deck: 'BLUE_CONTROL', tier: 2, color: 'U', says: 'The tide always turns. Mostly my way.' },
  { name: 'Gravedigger', deck: 'BLACK_REANIMATOR', tier: 2, color: 'B', says: 'I only bury them. What they do afterwards is their business.' },
  { name: 'Minstrel', deck: 'RED_AGGRO', tier: 1, color: 'R', says: 'I play fast, loud and a little out of tune. Cards too.' },
  { name: 'Blacksmith', deck: 'RED_BURN', tier: 2, color: 'R', says: 'Strike while it is hot. That goes for iron and for cards.' },
];

/** Who steals in the towns. */
export const THIEF = 'Cutpurse';

/** What a visitor sees and hears while something is going on in the town. */
export const EVENTS = {
  market: 'It is market day. The card shop has two extra cards.',
  feast: 'The town has a feast, and tonight nobody pays for a bed.',
  thief: 'A hand is in your purse, and then it is gone, with %s gold.',
};

/** One of a list, always the same for the same words. */
function oneOf(list, ...words) {
  let sum = 7;
  for (const letter of words.join('/')) sum = (sum * 31 + letter.charCodeAt(0)) % 1000003;
  return list[sum % list.length];
}

/** What a visitor should know about the town: two lines. */
export function townLines({ townData: { name }, terrain, manaLink: held }) {
  const land = LANDS[terrain.id] ?? LANDS.PLAINS;
  return [HISTORY[name] ?? `Few maps show ${name}, and the people there like it that way.`, held ? HELD[held] : oneOf(land, name)];
}

/** Who is there for a service of this town, and what they say. Null if nobody is. */
export function keeperOf({ townData: { name }, manaLink: held }, service) {
  const keeper = KEEPERS[service];
  if (!keeper) return null;
  // The shopkeeper buys too.
  const { names } = service === 'sell' ? KEEPERS.shop : keeper;
  const lines = held && keeper.held.length ? keeper.held : keeper.says;
  return { service: service === 'sell' ? 'shop' : service, who: `${oneOf(names, name, keeper.trade)}, ${keeper.trade}`, says: oneOf(lines, name, service, held ? MAGE_NAMES[held] : '') };
}
