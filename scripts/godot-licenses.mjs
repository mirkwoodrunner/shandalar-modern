// scripts/godot-licenses.mjs
// Puts the license of everything that ships into the licenses folder of an exported game.
// godot-export.mjs calls it. By hand:  node scripts/godot-licenses.mjs <folder of the build>
//
// It goes by the list of libraries in the build itself, and fails if it finds no license for one.
// So a new library can't be shipped without its license.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const packages = process.env.NUGET_PACKAGES ?? `${homedir()}/.nuget/packages`;
const IS_LICENSE = /licen[sc]e|notice|copying/i;
// Part of Godot, and under its license.
const FROM_GODOT = /^GodotSharp\//;

export function writeLicenses(build, godot) {
  const out = `${build}/licenses`;
  rmSync(out, { recursive: true, force: true });

  const copy = (from, folder, name) => {
    mkdirSync(`${out}/${folder}`, { recursive: true });
    copyFileSync(from, `${out}/${folder}/${name}`);
  };
  copy(`${root}LICENSE`, 'ShandalarModern', 'LICENSE.txt');
  copy(`${root}THIRD_PARTY_NOTICES.md`, 'ShandalarModern', 'THIRD_PARTY_NOTICES.md');

  const fonts = readdirSync(`${root}godot/Fonts`);
  const named = fonts.filter(f => f.endsWith('-OFL.txt'));
  for (const font of fonts.filter(f => /\.(ttf|otf)$/.test(f))) {
    if (!named.some(f => font.startsWith(f.slice(0, -'-OFL.txt'.length)))) throw new Error(`No license for the font ${font}.`);
  }
  for (const file of named) copy(`${root}godot/Fonts/${file}`, 'Fonts', file);

  // Every sound and piece of music has to be in its folder's list, and everybody in the lists has to be in the credits.
  const credits = readFileSync(`${root}godot/Scripts/Title/CreditsPanel.cs`, 'utf8');
  const artists = new Set();
  for (const folder of ['Sounds', 'Music']) {
    const list = readFileSync(`${root}godot/${folder}/SOURCES.md`, 'utf8');
    for (const file of readdirSync(`${root}godot/${folder}`).filter(f => /\.(ogg|wav|mp3)$/.test(f))) {
      if (!list.includes(`\`${file.replace(/(-\d+)?\.\w+$/, '')}\``)) throw new Error(`No source for the sound ${folder}/${file}.`);
    }
    for (const [, by] of list.matchAll(/\| ([^|(]+?)(?: \([^|]*\))? \| CC0 \|/g)) artists.add(by);
    copy(`${root}godot/${folder}/SOURCES.md`, folder, 'SOURCES.txt');
  }

  if (artists.size === 0) throw new Error('No names in the lists of sounds.');
  for (const artist of artists) if (!credits.includes(`"${artist}"`)) throw new Error(`${artist} is not in the credits.`);

  mkdirSync(`${out}/Godot`, { recursive: true });
  const text = resolve(`${out}/Godot/LICENSE.txt`);
  spawnSync(godot, ['--headless', '--path', `${root}godot`, '--script', `${root}scripts/godot-licenses.gd`, '--', text], { timeout: 60_000 });
  if (!existsSync(text) || !readFileSync(text, 'utf8').includes('Permission is hereby granted')) throw new Error('Godot did not write its license.');

  // Several packages can have the same texts. Those share a folder.
  const groups = new Map();
  for (const library of librariesIn(build)) {
    const folder = `${packages}/${library.replace(/^runtimepack\./, '').toLowerCase()}`;
    const files = licensesIn(folder);
    if (files.length === 0) throw new Error(`No license for ${library} in ${folder}.`);
    const same = files.map(f => `${f}\n${readFileSync(`${folder}/${f}`, 'utf8')}`).join('\n');
    const name = library.replace(/^runtimepack\./, '').replace('/', '-');
    if (!groups.has(same)) groups.set(same, { folder, files, names: [] });
    groups.get(same).names.push(name);
  }
  for (const { folder, files, names } of groups.values()) {
    for (const file of files) copy(`${folder}/${file}`, names[0], textName(file));
  }

  writeFileSync(`${out}/README.txt`, readme([...groups.values()].map(g => g.names), [...artists]).replaceAll('\n', '\r\n'));
  return readdirSync(out).length - 1;
}

/** The libraries in the build, as "name/version". */
function librariesIn(build) {
  const data = readdirSync(build).filter(f => f.startsWith('data_'));
  const lists = data.flatMap(d => readdirSync(`${build}/${d}`).filter(f => f.endsWith('.deps.json')).map(f => `${build}/${d}/${f}`));
  if (lists.length !== 1) throw new Error(`Expected one list of libraries in ${build}, found ${lists.length}.`);
  return Object.entries(JSON.parse(readFileSync(lists[0], 'utf8')).libraries)
    .filter(([name, { type }]) => type !== 'project' && !FROM_GODOT.test(name))
    .map(([name]) => name);
}

/** The license files at the top of a package, and everything in its licenses folder. */
function licensesIn(folder) {
  if (!existsSync(folder)) return [];
  const top = readdirSync(folder, { withFileTypes: true });
  const files = top.filter(f => f.isFile() && IS_LICENSE.test(f.name)).map(f => f.name);
  if (!top.some(f => f.isDirectory() && f.name === 'licenses')) return files.sort();
  const more = readdirSync(`${folder}/licenses`, { recursive: true, withFileTypes: true }).filter(f => f.isFile());
  return [...files, ...more.map(f => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').slice(folder.length + 1))].sort();
}

/** One flat name for a file, which opens with a double click: licenses/V8/LICENSE.v8 becomes V8-LICENSE.v8.txt. No spaces: GitHub changes them in a release. */
const textName = file => `${file.replace(/^licenses\//, '').replaceAll('/', '-')}${/\.(txt|md)$/i.test(file) ? '' : '.txt'}`;

const readme = (groups, artists) => `Shandalar Modern
================

An unofficial, free fan game. It is not made, approved or supported by Wizards of the Coast.
Magic: The Gathering, its cards and their art belong to Wizards of the Coast.
Card art is downloaded from Scryfall, and the artist is named on each card. The one exception is the folder "art" beside
the game, with the pictures of Spectral Chaos: a set designed by Barry Reich, and reconstructed by RagingRiver, who gave
permission to use them here. They are not covered by the game's license.

The game itself is free software under the GNU General Public License, version 3 or later, without any
warranty. Some of its rules code is adapted from Forge (https://github.com/Card-Forge/forge).
See the folder "ShandalarModern".

The source code of every version is at https://github.com/mirkwoodrunner/shandalar-modern
For version 1.2.3, look for the tag v1.2.3 there.

It is made with the parts below. Each folder has their licenses.

- Godot
- Fonts (Almendra, Cinzel and Crimson Text)
- Sounds and Music (public domain, by ${artists.slice(0, -1).join(', ')} and ${artists.at(-1)})
${groups.map(names => `- ${names.join('\n  and ')}\n  (in "${names[0]}")`).join('\n')}

Microsoft.ClearScript.V8.Native contains V8, the JavaScript engine by Google.
`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [build] = process.argv.slice(2);
  if (!build || !process.env.GODOT) {
    console.error('Usage: node scripts/godot-licenses.mjs <folder of the build>, with GODOT set to the Godot binary.');
    process.exit(1);
  }
  console.log(`Wrote the licenses of ${writeLicenses(resolve(build), process.env.GODOT)} parts to ${build}/licenses`);
}
