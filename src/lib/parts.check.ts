// Run: node --experimental-strip-types src/lib/parts.check.ts
import assert from 'node:assert/strict';

import { buildParts, latestPerType, lifeFraction, partStatus, type TrackedRow } from './parts.ts';

const today = new Date('2026-09-29');
const base = { odometer: 134550, unit: 'km' as const, lastDate: '2026-06-07', today };

// Design 06: 450 km left → soon.
const soon = partStatus({ ...base, lastReading: 125000, intervalKm: 10000, intervalMonths: null })!;
assert.equal(soon.remainingKm, 450);
assert.equal(soon.state, 'soon');

// Overdue by 800 km.
const late = partStatus({ ...base, lastReading: 93750, intervalKm: 40000, intervalMonths: null })!;
assert.equal(late.remainingKm, -800);
assert.equal(late.state, 'overdue');

// Time alone makes it overdue; plenty of km left.
assert.equal(partStatus({ ...base, lastReading: 134000, intervalKm: 5000, intervalMonths: 3 })!.state, 'overdue');
// 12 days left → soon.
assert.equal(partStatus({ ...base, lastDate: '2026-04-11', lastReading: null, intervalKm: 5000, intervalMonths: 6 })!.remainingDays, 12);
// The due date is a local calendar date (no UTC shift).
assert.equal(partStatus({ ...base, lastDate: '2026-04-20', lastReading: null, intervalKm: null, intervalMonths: 6 })!.dueDate, '2026-10-20');
// Far from due → ok. Every unit uses the same 1,000 threshold as the server (item_health).
assert.equal(partStatus({ ...base, lastReading: 134000, intervalKm: 10000, intervalMonths: 12 })!.state, 'ok');
assert.equal(partStatus({ ...base, unit: 'h', odometer: 1240, lastReading: 1200, intervalKm: 80, intervalMonths: null })!.state, 'soon');
// No date known: months can't be measured, km still can.
assert.equal(partStatus({ ...base, lastDate: null, lastReading: null, intervalKm: 5000, intervalMonths: 6 }), null);
assert.equal(partStatus({ ...base, lastDate: null, lastReading: 134000, intervalKm: 5000, intervalMonths: 6 })!.dueDate, null);
// No interval → not a tracked part.
assert.equal(partStatus({ ...base, lastReading: 1, intervalKm: null, intervalMonths: null }), null);
// Overdue sorts before soon.
assert.ok(late.urgency < soon.urgency);

// Life bar: 450 of 10000 km left = 95.5% used; overdue is full + over; time-only is tracked by days.
assert.deepEqual(lifeFraction(soon, 10000), { used: 0.955, over: false, by: 'km' });
assert.deepEqual(lifeFraction(late, 40000), { used: 1, over: true, by: 'km' });
assert.equal(lifeFraction(partStatus({ ...base, lastDate: '2026-04-20', lastReading: null, intervalKm: null, intervalMonths: 6 })!, null).by, 'days');

assert.deepEqual(
  latestPerType([
    { id: 1, service_type_id: 'a' },
    { id: 2, service_type_id: 'b' },
    { id: 3, service_type_id: 'a' },
    { id: 4, service_type_id: null },
  ]).map((l) => l.id),
  [1, 2],
);

// v2 parts from tracked items: defaults from the job, the car's own interval wins, weight and picture come along,
// an expired snooze is ignored, a part with nothing to measure is left out, most urgent first.
const job = (over: Partial<NonNullable<TrackedRow['job_types']>> = {}): TrackedRow['job_types'] => ({
  name_en: 'Engine oil change', name_ar: 'تغيير زيت', system_id: 1, default_interval_km: 5000, default_interval_months: 6,
  systems: { health_weight: 1 }, service_type_job_map: [{ service_types: { name_en: 'Oil Filter', sort: 2 } }, { service_types: { name_en: 'Oil Change', sort: 1 } }], ...over,
});
const row = (over: Partial<TrackedRow>): TrackedRow => ({
  id: 'x', job_type_id: 'j', interval_km: null, interval_months: null, last_done_km: 130000, last_done_date: '2026-09-01',
  last_done_visit_id: 'v', snoozed_until: null, job_types: job(), catalog_items: null, ...over,
});
const built = buildParts({ current_odometer: 134550, odometer_unit: 'km' }, [
  row({ id: 'oil', snoozed_until: '2026-09-20' }), // 450 km left, snooze already over
  row({ id: 'pads', interval_km: 40000, job_types: job({ name_en: 'Front brake pads replacement', default_interval_km: 20000, default_interval_months: null, systems: { health_weight: 2 }, service_type_job_map: [] }), snoozed_until: '2026-10-05' }),
  row({ id: 'never', last_done_km: null, last_done_date: null }),
  row({ id: 'part', job_type_id: null, job_types: null, catalog_items: { name_en: 'Wiper', name_ar: 'مساحات', system_id: 15, systems: null } }),
], today);
assert.deepEqual(built.map((p) => p.id), ['oil', 'pads']); // 'never' and the catalog part have no interval to measure
assert.equal(built[0].art, 'Oil Change');
assert.equal(built[0].snoozedUntil, null);
assert.equal(built[0].status.state, 'soon');
assert.equal(built[1].intervalKm, 40000);
assert.equal(built[1].weight, 2);
assert.equal(built[1].art, null);
assert.equal(built[1].snoozedUntil, '2026-10-05');

console.log('parts ok');

// L-24: 0 on the car = not by this, even when the catalog has a default.
console.assert(
  buildParts({ current_odometer: 140000, odometer_unit: 'km' }, [row({ interval_km: 0, job_types: job({ default_interval_km: 5000, default_interval_months: 6 }) })])[0]?.intervalKm === null,
  'interval 0 switches km off',
);
