#!/usr/bin/env node
// scripts/run-audit.js
// After targeted work, runs one part of the tests that it didn't touch, picked at random:
//   npm run test:audit -- @engine                    another tag
//   npm run test:audit -- --files <files just run>   another file
// A failure exits non-zero with a STOP message.

import { ALL_TAGS, filesOrTags, findTestFiles, runVitest } from './lib/test-scope.js';

const { files, tags } = filesOrTags('audit');
const rest = files
  ? findTestFiles().filter(f => !files.some(done => f === done.replaceAll('\\', '/').replace(/^\.\//, '')))
  : ALL_TAGS.filter(t => !tags.includes(t));
if (!rest.length) {
  console.log('[audit] Nothing is left to audit. This is not a pass.');
  process.exit(0);
}
const pick = rest[Math.floor(Math.random() * rest.length)];
console.log(`[audit] Selected: ${pick}`);
if (!runVitest('audit', files ? [pick] : ['--tags-filter', pick.slice(1)])) {
  console.error(`\n[audit] FAILURE in untouched area "${pick}". This change has a side effect outside its declared scope.`);
  console.error('[audit] STOP. Do not proceed with the current task. See CLAUDE.md, "Targeted and audit scripts".');
  process.exit(1);
}
console.log(`\n[audit] Audit passed for: ${pick}`);
