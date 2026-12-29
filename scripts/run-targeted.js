#!/usr/bin/env node
// scripts/run-targeted.js
// Runs the tests with any of the given tags: npm run test:targeted -- @engine @overworld
// Or those in given files: npm run test:targeted -- --files tests/scenarios/gloom.test.js

import { filesOrTags, runVitest } from './lib/test-scope.js';

const { files, tags } = filesOrTags('targeted');
const passed = runVitest('targeted', files ?? ['--tags-filter', tags.map(t => t.slice(1)).join(' or ')]);
console.log(`\n[targeted] ${passed ? 'PASSED' : 'FAILED'}: ${(files ?? tags).join(', ')}`);
process.exit(passed ? 0 : 1);
