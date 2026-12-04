// Run: node --experimental-strip-types src/lib/quickAdd.check.ts
import assert from 'node:assert/strict';

import { isFresh } from './quickAdd.ts';

// 24-hour edit window.
const now = Date.parse('2026-10-12T12:00:00Z');
assert.equal(isFresh('2026-10-12T11:00:00Z', now), true);
assert.equal(isFresh('2026-10-11T12:00:01Z', now), true);
assert.equal(isFresh('2026-10-11T12:00:00Z', now), false); // exactly 24 hours: reason needed
assert.equal(isFresh('2026-10-01T00:00:00Z', now), false);
console.log('quickAdd ok');
