// scripts/lib/test-scope.js
// What run-targeted.js and run-audit.js share. All tests are Vitest tests. Those of the web version and of
// Learn Mode, among them all Playwright specs, were removed on 2026-12-28.

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

export const ALL_TAGS = ['@engine', '@overworld', '@premodern'];

/** Every test file, as vite.config.js includes them. */
export const findTestFiles = () => ['src', 'tests'].flatMap(dir => readdirSync(dir, { recursive: true })
  .map(f => `${dir}/${f.replaceAll('\\', '/')}`).filter(f => /\.test\.[jt]sx?$|^tests\/[^/]+\.mjs$/.test(f) && !f.includes('_template')));

/** The files or tags on the command line. Anything else ends the script. */
export function filesOrTags(script) {
  const args = process.argv.slice(2);
  const stop = why => { console.error(`[${script}] Error: ${why}. Usage: npm run test:${script} -- @engine, or --files <test files>`); process.exit(1); };
  if (args[0] === '--files') return args.length > 1 ? { files: args.slice(1) } : stop('no files given');
  const unknown = args.filter(t => !ALL_TAGS.includes(t));
  if (unknown.length) stop(`unknown: ${unknown.join(', ')}. Valid tags: ${ALL_TAGS.join(', ')}`);
  return args.length ? { tags: args } : stop('no tags given');
}

/** Whether these tests pass. */
export function runVitest(script, args) {
  console.log(`[${script}] vitest run ${args.join(' ')}`);
  return spawnSync('npx', ['vitest', 'run', ...args.map(a => (/\s/.test(a) ? `"${a}"` : a))], { stdio: 'inherit', shell: true }).status === 0;
}
