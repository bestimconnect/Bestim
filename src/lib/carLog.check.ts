// Run: node --experimental-strip-types src/lib/carLog.check.ts
import assert from 'node:assert/strict';

import { carLog, scopeOf } from './carLog.ts';

const noon = (d: string) => `${d}T12:00:00`;
const systemOf = { jOil: 1, jWash: null }; // job_types.system_id
const visit = (id: string, d: string, odo: number | null, job: string | null) => ({ id, visit_date: d, created_at: noon(d), odometer: odo, jobs: [{ job_type_id: job }] });
const visits = [visit('oil1', '2026-09-10', 80000, 'jOil'), visit('wash1', '2026-08-01', null, 'jWash'), visit('own1', '2026-07-01', null, null)];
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

assert.deepEqual(ids('all'), ['r3', 'r2', 'f1', 'oil1', 'wash1', 'own1']); // newest first; a visit's (or old log's) cost and the same-day reading are not listed twice
assert.deepEqual(ids('maintenance'), ['oil1', 'wash1', 'own1']);
assert.deepEqual(ids('cost'), ['f1']);
assert.deepEqual(ids('reading'), ['r3', 'r2']);

// Filters: a system reaches its jobs; s0 takes whole-car and own-named jobs, so every visit has a filter; c<code> one cost category.
assert.deepEqual(ids('all', scopeOf('s1', systemOf)), ['oil1']);
assert.deepEqual(ids('all', scopeOf('s0', systemOf)), ['wash1', 'own1']);
assert.deepEqual(ids('all', scopeOf('cfuel', systemOf)), ['f1']);
assert.deepEqual(ids('cost', scopeOf('s1', systemOf)), []);
assert.equal(scopeOf(null, systemOf), null);

console.log('carLog ok');
