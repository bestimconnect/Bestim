// The app's part maths (src/lib/parts.ts, src/lib/health.ts) must agree with the server's (item_health, car_health in
// supabase/migrations/20261121100000_v2_save_visit_health.sql). Read-only: one SELECT on the linked DEV database.
// Run from bestim-app: node --experimental-strip-types --no-warnings scripts/check-health-parity.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { carHealth } from '../src/lib/health.ts';
import { buildParts, partStatus } from '../src/lib/parts.ts';

const DEV = 'btfjrrimrqksylznkglc';
if (readFileSync('supabase/.temp/project-ref', 'utf8').trim() !== DEV) throw new Error('not linked to DEV, refusing to run');
const sql = (q) => JSON.parse(execFileSync('supabase', ['db', 'query', '--linked', '-o', 'json', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).rows;

// 1. One item: [odometer, last_km, last_date, interval_km, interval_months, today]
const cases = [
  [134550, 125000, '2026-06-07', 10000, null, '2026-09-29'], // 450 km left: soon
  [134550, 93750, '2026-06-07', 40000, null, '2026-09-29'], // 800 km over: overdue
  [134550, 134000, '2026-06-07', 5000, 3, '2026-09-29'], // time over: overdue
  [134550, null, '2026-04-11', 5000, 6, '2026-09-29'], // 12 days left: soon
  [134550, 134000, '2026-06-07', 10000, 12, '2026-09-29'], // ok
  [134550, 128000, '2026-06-07', 10000, 12, '2026-09-29'], // 35% left: ok
  [134550, 129000, '2026-06-07', 20000, null, '2026-09-29'], // 72% left: ok
  [134550, 120000, '2026-06-07', 20000, null, '2026-09-29'], // 27% left, 5,450 km: soon by the 30% rule
  [134550, 134550, '2026-09-29', 5000, 6, '2026-09-29'], // just done
  [134550, 140000, '2026-09-01', 5000, null, '2026-09-29'], // last reading above the car's: full life
  [50000, null, null, 5000, 6, '2026-09-29'], // nothing to measure
  [50000, 45000, null, 5000, 6, '2026-09-29'], // km only (no date)
  [50000, null, '2026-01-31', null, 1, '2026-02-27'], // month end: due 2026-02-28, 1 day left
  [50000, null, '2025-12-02', null, 12, '2026-12-02'], // due today: overdue
];
const values = cases.map((c, i) => `(${i}, ${c.map((v) => (v == null ? 'null' : typeof v === 'string' ? `'${v}'` : v)).join(', ')})`).join(', ');
const server = sql(`select f.i, h.health, h.state, h.remaining_km, h.remaining_days, h.due_date
  from (values ${values}) f(i, odo, last_km, last_date, ikm, imo, today)
  cross join lateral public.item_health(f.odo, f.last_km, f.last_date::date, f.ikm, f.imo, f.today::date) h order by f.i`);

let n = 0;
for (const s of server) {
  const [odometer, lastReading, lastDate, intervalKm, intervalMonths, today] = cases[s.i];
  const app = partStatus({ odometer, unit: 'km', lastReading, lastDate, intervalKm, intervalMonths, today: new Date(`${today}T00:00:00`) });
  const label = `case ${s.i} ${JSON.stringify(cases[s.i])}`;
  assert.equal(app?.state ?? null, s.state, `${label}: state`);
  if (!app) continue;
  assert.equal(app.remainingKm, s.remaining_km, `${label}: km left`);
  assert.equal(app.remainingDays, s.remaining_days, `${label}: days left`);
  assert.equal(app.dueDate, s.due_date, `${label}: due date`);
  assert.ok(Math.abs(Math.min(1, Math.max(0, app.urgency)) - Number(s.health)) < 1e-9, `${label}: health ${app.urgency} vs ${s.health}`);
  n++;
}

// 2. Every DEV car: the app's weighted score from its tracked items = car_health().
const cars = sql(`select v.id, v.current_odometer, v.odometer_unit, (now() at time zone 'Africa/Cairo')::date::text as today, public.car_health(v.id) as server,
  coalesce((select jsonb_agg(jsonb_build_object(
    'id', t.id, 'job_type_id', t.job_type_id, 'interval_km', t.interval_km, 'interval_months', t.interval_months,
    'last_done_km', t.last_done_km, 'last_done_date', t.last_done_date, 'last_done_visit_id', t.last_done_visit_id, 'snoozed_until', t.snoozed_until,
    'job_types', (select jsonb_build_object('name_en', j.name_en, 'name_ar', j.name_ar, 'system_id', j.system_id,
        'default_interval_km', j.default_interval_km, 'default_interval_months', j.default_interval_months,
        'systems', (select jsonb_build_object('health_weight', s.health_weight) from public.systems s where s.id = j.system_id),
        'service_type_job_map', '[]'::jsonb) from public.job_types j where j.id = t.job_type_id),
    'catalog_items', (select jsonb_build_object('name_en', c.name_en, 'name_ar', c.name_ar, 'system_id', c.system_id,
        'systems', (select jsonb_build_object('health_weight', s.health_weight) from public.systems s where s.id = c.system_id))
      from public.catalog_items c where c.id = t.catalog_item_id)))
    from public.tracked_items t where t.vehicle_id = v.id), '[]'::jsonb) as rows
  from public.vehicles v where v.deleted_at is null order by v.created_at`);
for (const car of cars) {
  const h = carHealth(buildParts(car, car.rows, new Date(`${car.today}T00:00:00`)));
  assert.equal(h.score, car.server.score, `car ${car.id}: score`);
  assert.deepEqual([h.ok, h.soon, h.late], [car.server.ok, car.server.soon, car.server.overdue], `car ${car.id}: states`);
}
console.log(`health parity ok: ${n} measurable items of ${cases.length} cases, ${cars.length} DEV cars`);
