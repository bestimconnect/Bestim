// Run: node --experimental-strip-types src/lib/pace.check.ts
import assert from 'node:assert/strict';

import { weeksLeft } from '../components/timeline/pace.ts';

// BUG-046: past due by distance, no pace: no weeks left (was "about 26 weeks" from the calendar).
assert.equal(weeksLeft({ remainingKm: -600, remainingDays: 180 }, null), 0);
assert.equal(weeksLeft({ remainingKm: 3000, remainingDays: -2 }, 50), 0);
assert.equal(weeksLeft({ remainingKm: 3500, remainingDays: 180 }, 50), 10);
assert.equal(weeksLeft({ remainingKm: 3500, remainingDays: 180 }, null), 26);
assert.equal(weeksLeft({ remainingKm: null, remainingDays: null }, null), null);
console.log('pace ok');
