// scripts/godot-release.mjs
// Makes the releases that the Godot game updates itself from. See docs/GODOT_UPDATES.md.
//
//   npm run godot:release -- keygen          make the signing key, once ever
//   npm run godot:release -- 0.4.0           build and sign version 0.4.0. Publishes nothing
//   npm run godot:release -- publish 0.4.0   put that build on GitHub, for every player
//
// Needs what godot-export.mjs needs, and for publishing the GitHub CLI (gh).
// SHANDALAR_RELEASE_KEY can name another place for the key. For trying things out, --last=<folder>
// takes the last release from there instead of from GitHub.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const REPO = 'mirkwoodrunner/shandalar-modern';
const TARGETS = { deck: 'linux', windows: 'windows' };
const VERSION = /^\d+\.\d+\.\d+$/;
const VERSION_LINE = /^config\/version="[^"\r\n]*"/m;

const root = fileURLToPath(new URL('..', import.meta.url));
const project = `${root}godot/project.godot`;
const releases = `${root}godot/build/release`;
const key = process.env.SHANDALAR_RELEASE_KEY ?? `${homedir()}/.shandalar-modern/release-key.pem`;

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const last = process.argv.find(a => a.startsWith('--last='))?.slice(7);
if (args[0] === 'keygen') tool('keygen', key, `${root}godot/Core/Updates/ReleaseKey.cs`);
else if (args[0] === 'publish' && VERSION.test(args[1])) publish(args[1]);
else if (VERSION.test(args[0])) await make(args[0]);
else fail('Usage: npm run godot:release -- keygen | <version> | publish <version>');

async function make(version) {
  if (!existsSync(key)) fail(`No signing key in ${key}.`);
  const out = `${releases}/v${version}`;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  const text = readFileSync(project, 'utf8');
  if (!VERSION_LINE.test(text)) fail('godot/project.godot has no config/version line.');
  writeFileSync(project, text.replace(VERSION_LINE, `config/version="${version}"`));

  // Both before the first build. That takes a minute, and GitHub closes the connection meanwhile.
  const before = {};
  for (const platform of Object.values(TARGETS)) before[platform] = await lastManifest(`manifest-${platform}.json`);
  for (const [target, platform] of Object.entries(TARGETS)) {
    run(process.execPath, [`${root}scripts/godot-export.mjs`, target]);
    tool('pack', key, `${root}godot/build/${target}`, platform, version, out, ...before[platform]);
  }
  console.log(`\nVersion ${version} is in godot/build/release/v${version}, and nothing is published.`);
  console.log(`Try it, commit godot/project.godot, push, then: npm run godot:release -- publish ${version}`);
}

// The last release's list, so that files it holds are not uploaded again. Only what is on GitHub counts.
async function lastManifest(name) {
  if (last) return [`${last}/${name}`];
  const answer = await fetch(`https://github.com/${REPO}/releases/latest/download/${name}`);
  if (answer.status === 404) return [];
  if (!answer.ok) fail(`GitHub answered ${answer.status} for the last release.`);
  const file = `${releases}/last-${name}`;
  writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  return [file];
}

function publish(version) {
  const out = `${releases}/v${version}`;
  if (!existsSync(out)) fail(`Make it first: npm run godot:release -- ${version}`);
  // The tag has to hold the source of what is published.
  const source = ['--', 'godot', 'src', 'scripts'];
  if (output('git', ['diff', 'HEAD', ...source]) || output('git', ['ls-files', '--others', '--exclude-standard', ...source])) fail('Commit your changes under godot, src and scripts first.');
  if (!readFileSync(project, 'utf8').includes(`config/version="${version}"`)) fail(`godot/project.godot is not at version ${version}.`);
  const commit = output('git', ['rev-parse', 'HEAD']);
  run('git', ['fetch', 'origin']);
  if (!output('git', ['branch', '-r', '--contains', commit])) fail('Push this commit first.');

  // A draft until every file is there, so nobody ever meets half a release.
  const tag = `v${version}`;
  const files = readdirSync(out);
  const notes = 'To install the game for the first time, see docs/GODOT_UPDATES.md. After that it updates itself from its start screen.';
  run('gh', ['release', 'create', tag, '--repo', REPO, '--draft', '--target', commit, '--title', `Shandalar Modern ${version}`, '--notes', notes]);
  // All the names at once are too long for a Windows command line.
  for (let i = 0; i < files.length; i += 100) {
    run('gh', ['release', 'upload', tag, '--repo', REPO, '--clobber', ...files.slice(i, i + 100).map(f => `${out}/${f}`)]);
  }
  const there = JSON.parse(output('gh', ['release', 'view', tag, '--repo', REPO, '--json', 'assets'])).assets.map(a => a.name);
  const missing = files.filter(f => !there.includes(f));
  if (missing.length > 0) fail(`The draft lacks ${missing.length} files, so it stays a draft: ${missing.slice(0, 3).join(', ')}`);
  run('gh', ['release', 'edit', tag, '--repo', REPO, '--draft=false', '--latest']);
  console.log(`Published ${tag}.`);
}

function tool(...given) {
  run('dotnet', ['run', '--project', `${root}tools/release`, '--', ...given]);
}

function run(command, given) {
  const done = spawnSync(command, given, { cwd: root, stdio: 'inherit' });
  if (done.status !== 0) fail(`${command} ${given[0]} failed.`);
}

function output(command, given) {
  const done = spawnSync(command, given, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (done.status !== 0) fail(`${command} ${given[0]} failed: ${done.stderr}`);
  return done.stdout.trim();
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
