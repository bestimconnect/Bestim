// Run: node --experimental-strip-types src/lib/carLog.check.ts
import assert from 'node:assert/strict';

import { carLog, scopeOf } from './carLog.ts';

const cats = [
  { id: 'eng', parent_id: null, expense_code: null },
  { id: 'oil', parent_id: 'eng', expense_code: null },
  { id: 'fuelTop', parent_id: null, expense_code: null },
  { id: 'fuel', parent_id: 'fuelTop', expense_code: 'fuel' },
];
const services = [{ id: 'oilChange', category_id: 'oil' }, { id: 'carWash', category_id: null }];
const noon = (d: string) => `${d}T12:00:00`;
const jobOf = { oilChange: 'jOil', carWash: 'jWash' }; // service_type_job_map
const visit = (id: string, d: string, odo: number | null, job: string | null) => ({ id, visit_date: d, created_at: noon(d), odometer: odo, jobs: [{ job_type_id: job }] });
const visits = [visit('oil1', '2026-09-10', 80000, 'jOil'), visit('wash1', '2026-08-01', null, 'jWash')];
const costs = [
  { id: 'f1', expense_date: '2026-09-20', created_at: noon('2026-09-20'), category: 'fuel', from_log: false, visit_id: null },
  { id: 'fromLog', expense_date: '2026-09-10', created_at: noon('2026-09-10'), category: 'maintenance', from_log: true, visit_id: null },
  { id: 'fromVisit', expense_date: '2026-09-10', created_at: noon('2026-09-10'), category: 'maintenance', from_log: false, visit_id: 'oil1' },
];
const readings = [
  { id: 'r1', reading: 80000, created_at: noon('2026-09-10') }, // the oil change's own reading
  { id: 'r2', reading: 80400, created_at: noon('2026-09-25') },
  { id: 'r3', reading: 80000, created_at: noon('2026-09-26') }, // same number, another day: listed
];
const ids = (kind: Parameters<typeof carLog>[3], scope = null as ReturnType<typeof scopeOf>) =>
  carLog(visits, costs, readings, kind, scope).map((e) => e.item.id);

assert.deepEqual(ids('all'), ['r3', 'r2', 'f1', 'oil1', 'wash1']); // newest first; a visit's (or old log's) cost and the same-day reading are not listed twice
assert.deepEqual(ids('maintenance'), ['oil1', 'wash1']);
assert.deepEqual(ids('cost'), ['f1']);
assert.deepEqual(ids('reading'), ['r3', 'r2']);

// Filters: a category reaches its subcategories' services and costs; a service only itself; readings drop out.
assert.deepEqual(ids('all', scopeOf('eng', cats, services, jobOf)), ['oil1']);
assert.deepEqual(ids('all', scopeOf('oil', cats, services, jobOf)), ['oil1']);
assert.deepEqual(ids('all', scopeOf('oilChange', cats, services, jobOf)), ['oil1']);
assert.deepEqual(ids('all', scopeOf('fuelTop', cats, services, jobOf)), ['f1']);
assert.deepEqual(ids('all', scopeOf('fuel', cats, services, jobOf)), ['f1']);
assert.deepEqual(ids('cost', scopeOf('eng', cats, services, jobOf)), []);
assert.equal(scopeOf(null, cats, services, jobOf), null);
assert.deepEqual(ids('all', scopeOf('oilChange', cats, services, {})), []); // a service with no job in the map matches no visit

console.log('carLog ok');
