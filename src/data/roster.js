// src/data/roster.js
// Who roams the land, in the nine strengths of the 1997 game, and which of them a campaign meets
// by now. SYSTEMS.md Section 34.3.

export const ROSTER = [
  { name: 'Pegasus Cavalry', archKey: 'PEGASUS_CAVALRY', color: 'W', level: 1 },
  { name: 'Reef Dancer', archKey: 'REEF_DANCER', color: 'U', level: 1 },
  { name: 'Risen Zombie', archKey: 'RISEN_ZOMBIE', color: 'B', level: 1 },
  { name: 'Goblin Raider', archKey: 'GOBLIN_RAIDER', color: 'R', level: 1 },
  { name: 'Forest Spider', archKey: 'FOREST_SPIDER', color: 'G', level: 1 },
  { name: 'Priestess', archKey: 'PRIESTESS', color: 'W', level: 2 },
  { name: 'Merfolk Shaman', archKey: 'MERFOLK_SHAMAN', color: 'U', level: 2 },
  { name: 'Undead Knight', archKey: 'UNDEAD_KNIGHT', color: 'B', level: 2 },
  { name: 'Sorcerer', archKey: 'SORCERER', color: 'R', level: 2 },
  { name: 'Elder Druid', archKey: 'ELDER_DRUID', color: 'G', level: 2 },
  { name: 'Knight of the Keep', archKey: 'KNIGHT_OF_THE_KEEP', color: 'W', level: 3 },
  { name: 'Tidal Sorcerer', archKey: 'TIDAL_SORCERER', color: 'U', level: 3 },
  { name: 'Shadow Specter', archKey: 'SHADOW_SPECTER', color: 'B', level: 3 },
  { name: 'Mountain Ogre', archKey: 'MOUNTAIN_OGRE', color: 'R', level: 3 },
  { name: 'Enchantress', archKey: 'ENCHANTRESS', color: 'G', level: 3 },
  { name: 'Fire Giant', archKey: 'FIRE_GIANT', color: 'R', level: 4 },
  { name: 'Fungus Master', archKey: 'FUNGUS_MASTER', color: 'G', level: 4 },
  { name: 'Mind Stealer', archKey: 'MIND_STEALER', color: 'B', level: 4 },
  { name: 'Sedge Beast', archKey: 'SEDGE_BEAST', color: 'B', level: 4 },
  { name: 'Tusk Guardian', archKey: 'TUSK_GUARDIAN', color: 'W', level: 4 },
  { name: 'Holy Crusader', archKey: 'HOLY_CRUSADER', color: 'W', level: 5 },
  { name: 'Sea Dragon', archKey: 'SEA_DRAGON', color: 'U', level: 5 },
  { name: "Mortis's Shade", archKey: 'MORTISS_SHADE', color: 'B', level: 5 },
  { name: 'Goblin Warlord', archKey: 'GOBLIN_WARLORD', color: 'R', level: 5 },
  { name: 'Ancient Wurm', archKey: 'ANCIENT_WURM', color: 'G', level: 5 },
  { name: 'Aga Galneer', archKey: 'AGA_GALNEER', color: 'B', level: 6 },
  { name: 'Alt-A-Kesh', archKey: 'ALT_A_KESH', color: 'U', level: 6 },
  { name: 'Queltosh', archKey: 'QUELTOSH', color: 'W', level: 6 },
  { name: 'Saltrem Tor', archKey: 'SALTREM_TOR', color: 'G', level: 6 },
  { name: 'Ape Lord', archKey: 'APE_LORD', color: 'G', level: 7 },
  { name: 'Centaur Shaman', archKey: 'CENTAUR_SHAMAN', color: 'B', level: 7 },
  { name: 'Centaur Warchief', archKey: 'CENTAUR_WARCHIEF', color: 'R', level: 7 },
  { name: 'Lord of Fate', archKey: 'LORD_OF_FATE', color: 'W', level: 7 },
  { name: 'Winged Stallion', archKey: 'WINGED_STALLION', color: 'U', level: 7 },
  { name: 'Arch Angel', archKey: 'ARCH_ANGEL', color: 'W', level: 8 },
  { name: "Xylos's Agent", archKey: 'XYLOSS_AGENT', color: 'U', level: 8 },
  { name: 'Nether Fiend', archKey: 'NETHER_FIEND', color: 'B', level: 8 },
  { name: 'Crag Hydra', archKey: 'CRAG_HYDRA', color: 'R', level: 8 },
  { name: 'Beast Master', archKey: 'BEAST_MASTER', color: 'G', level: 8 },
  { name: 'Kiska-Ra', archKey: 'KISKA_RA', color: 'W', level: 9 },
  { name: 'Whim', archKey: 'WHIM', color: 'U', level: 9 },
  { name: 'Mandurang', archKey: 'MANDURANG', color: 'B', level: 9 },
  { name: 'Dracur', archKey: 'DRACUR', color: 'R', level: 9 },
  { name: 'Prismat', archKey: 'PRISMAT', color: 'G', level: 9 },
];

/** The starting life of each level, as in the 1997 game on its easiest setting. */
export const LEVEL_LIFE = [10, 12, 14, 16, 18, 19, 20, 22, 24];

export const LEVELS = LEVEL_LIFE.length;

/** How often the mix gives the level below the usual one, and how often the one above. */
export const EASIER = 0.3;
export const HARDER = 0.2;

/** The usual level after this many lairs: one higher for each. */
export const usualLevel = lairs => Math.min(LEVELS, lairs + 1);

/** A level from the mix. At the two ends, the missing side goes to the usual level. */
export function mixLevel(lairs, random) {
  const usual = usualLevel(lairs);
  const r = random();
  if (r < EASIER) return Math.max(1, usual - 1);
  return r < 1 - HARDER ? usual : Math.min(LEVELS, usual + 1);
}

/** Somebody from the mix, of one color if asked. Without one of that color there, the next level down or up. */
export function pickEnemy(lairs, random, color = null) {
  const list = color ? ROSTER.filter(e => e.color === color) : ROSTER;
  const level = mixLevel(lairs, random);
  for (let off = 0; off < LEVELS; off++) {
    for (const at of [level - off, level + off]) {
      const found = list.filter(e => e.level === at);
      if (found.length) return found[Math.floor(random() * found.length)];
    }
  }
  return null;
}
