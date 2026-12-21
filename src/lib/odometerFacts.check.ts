// Run: node --experimental-strip-types --no-warnings src/lib/odometerFacts.check.ts
import assert from 'node:assert/strict';

import { dailyAverage, nextService, readingCheck } from './odometerFacts.ts';

const today = new Date(2026, 10, 3, 12);
const r = (reading: number, d: string) => ({ reading, created_at: `${d}T10:00:00` });

assert.equal(dailyAverage([r(1300, '2026-11-02'), r(1000, '2026-10-23')], today), 30); // 300 km over 10 days
assert.equal(dailyAverage([r(1300, '2026-11-02')], today), null); // one reading
assert.equal(dailyAverage([r(1300, '2026-11-02'), r(1200, '2026-11-01')], today), null); // under 3 days
assert.equal(dailyAverage([r(900, '2026-11-02'), r(1000, '2026-10-01')], today), null); // no growth
assert.equal(dailyAverage([r(1300, '2026-11-02'), r(100, '2026-05-01')], today), null); // old reading ignored, one left

const part = (remainingKm: number | null, remainingDays: number | null, urgency: number, intervalKm: number | null = 5000) => ({ intervalKm, status: { remainingKm, remainingDays, urgency } });
assert.deepEqual(nextService([part(4200, null, 0.84), part(900, null, 0.18)]), { km: 900 });
assert.deepEqual(nextService([part(900, null, 0.18)], 300), { km: 600 });
assert.deepEqual(nextService([part(5000, 13, 13 / 180)]), { days: 13 }); // L-23: time comes first
assert.deepEqual(nextService([part(900, null, 0.18), part(5000, -29, -0.16)]), { days: -29 });
assert.deepEqual(nextService([part(500, 100, 0.1)]), { km: 500 });
assert.equal(nextService([]), null);
// readingCheck (BUG-011, BUG-044): car at 86,600 since 1 Dec; one visit at 80,000 on 1 Oct.
const car = { current_odometer: 86600, odometer_updated_at: '2026-12-01T10:00:00Z', odometer_unit: 'km' };
const vs = [{ visit_date: '2026-10-01', odometer: 80000 }, { visit_date: '2026-11-01', odometer: null }];
assert.equal(readingCheck(1000, '2026-12-11', '2026-12-11', car, vs), 'lower'); // today, below the car
assert.equal(readingCheck(86700, '2026-12-11', '2026-12-11', car, vs), null);
assert.equal(readingCheck(1000, '2026-10-08', '2026-12-11', car, vs), 'odd'); // past, below an earlier visit
assert.equal(readingCheck(84000, '2026-10-08', '2026-12-11', car, vs), null); // past, between: fine
assert.equal(readingCheck(95000, '2026-10-02', '2026-12-11', car, vs), 'odd'); // 15,000 km in a day
assert.equal(readingCheck(99000, '2026-12-10', '2026-12-11', car, vs), 'odd'); // 12,400 km in 9 days from the car's reading
assert.equal(readingCheck(500, '2026-12-11', '2026-12-11', { ...car, odometer_updated_at: null, current_odometer: 0 }, []), null); // no reading yet
console.log('odometerFacts ok');
