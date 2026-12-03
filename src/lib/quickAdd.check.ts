// Run: node --experimental-strip-types src/lib/quickAdd.check.ts
import assert from 'node:assert/strict';

import { expenseChip, isFresh, topChips } from './quickAdd.ts';

const defaults = ['x:fuel', 'x:wash', 'x:parking', 'x:tolls', 'x:insurance', 'x:license', 'x:other'];
const cost = (category: string, from_log = false) => ({ category, from_log });

assert.deepEqual(topChips([], defaults), defaults.slice(0, 6)); // a new owner gets the defaults, cut at 6
// Most used first, no duplicates.
assert.deepEqual(topChips([cost('tolls'), cost('parking'), cost('tolls')], defaults), ['x:tolls', 'x:parking', 'x:fuel', 'x:wash', 'x:insurance', 'x:license']); // ties: first seen first
// A service's own cost doesn't count as a running cost.
assert.deepEqual(topChips([cost('maintenance'), cost('wash', true)], defaults), defaults.slice(0, 6));
assert.equal(expenseChip('fuel'), 'x:fuel');
// 24-hour edit window.
const now = Date.parse('2026-10-12T12:00:00Z');
assert.equal(isFresh('2026-10-12T11:00:00Z', now), true);
assert.equal(isFresh('2026-10-11T12:00:01Z', now), true);
assert.equal(isFresh('2026-10-11T12:00:00Z', now), false); // exactly 24 hours: reason needed
assert.equal(isFresh('2026-10-01T00:00:00Z', now), false);
console.log('quickAdd ok');
