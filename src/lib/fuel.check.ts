// Run: node --experimental-strip-types src/lib/fuel.check.ts
import assert from 'node:assert/strict';

import { consumption, fuelGap } from './fuel.ts';

const fill = (odometer_reading: number | null, liters: number | null, amount: number, full_tank = true, id?: string) => ({ odometer_reading, liters, amount, full_tank, id });

assert.equal(consumption([]), null);
assert.equal(consumption([fill(1000, 40, 400)]), null); // one fill-up is not a pair
assert.equal(consumption([fill(1000, 40, 400), fill(1400, null, 400), fill(null, 30, 300)]), null); // litres or reading missing: not counted

// Out of order on purpose: 1000 → 1400 (30 L, 300 EGP) → 1900 (40 L, 480 EGP).
const c = consumption([fill(1900, 40, 480), fill(1000, 40, 400), fill(1400, 30, 300)])!;
assert.equal(c.pairs, 2);
assert.deepEqual(c.latest, { kmPerLiter: 500 / 40, lPer100: 8, costPerKm: 480 / 500 });
assert.deepEqual(c.average, { kmPerLiter: 900 / 70, lPer100: (70 / 900) * 100, costPerKm: 780 / 900 }); // totals, not a mean of pairs (BUG-074)
// BUG-074's example: 5 EGP over 10 km and 4 EGP over 90 km is 9 / 100, not the mean 0.27.
assert.equal(consumption([fill(0, 1, 0), fill(10, 1, 5), fill(100, 1, 4)])!.average.costPerKm, 0.09);

// A partial fill-up adds its litres and money to the next full tank's figure; it never closes a pair itself.
// 1000 full → 1200 partial (10 L, 100) → 1600 full (20 L, 220): 600 km on 30 L, 320 EGP.
const p = consumption([fill(1000, 40, 400, true, 'a'), fill(1200, 10, 100, false, 'b'), fill(1600, 20, 220, true, 'c')])!;
assert.equal(p.pairs, 1);
assert.deepEqual(p.latest, { kmPerLiter: 600 / 30, lPer100: 5, costPerKm: 320 / 600 });
assert.deepEqual([...p.byFill.keys()], ['c']);

// Partial fill-ups before the first full tank don't count; ending on a partial gives no figure yet.
assert.equal(consumption([fill(900, 10, 100, false), fill(1000, 40, 400), fill(1300, 15, 150, false)]), null);

// Rows saved before the switch existed (no full_tank) count as full.
assert.equal(consumption([{ odometer_reading: 1000, liters: 40, amount: 400 }, { odometer_reading: 1400, liters: 32, amount: 320 }])!.latest.kmPerLiter, 400 / 32);

// Same reading twice (a pair with no distance) is ignored.
assert.equal(consumption([fill(1000, 40, 400), fill(1000, 35, 350)]), null);

// L/100 km: 500 km on 40 L = 8.
assert.equal(consumption([fill(1000, 40, 400), fill(1500, 40, 480)])!.latest.lPer100, 8);

// Why there is no figure yet.
assert.equal(fuelGap([]), 'noFills');
assert.equal(fuelGap([fill(1000, null, 400)]), 'noLiters');
assert.equal(fuelGap([fill(null, 40, 400), fill(null, 30, 300)]), 'noReading');
assert.equal(fuelGap([fill(1000, 40, 400)]), 'needMore');

console.log('fuel ok');
