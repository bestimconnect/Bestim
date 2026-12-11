import assert from 'node:assert/strict';

import { buildJobs, fromVoiceCard, groupCards, jobTotal, toDetailed, type DraftJob } from './visitDraft.ts';
import type { MaintenanceRecord } from './voiceRecords.ts';

const base: DraftJob = { key: 'a', jobTypeId: 'j1', nameEn: 'Oil change', nameAr: 'تغيير زيت', specialist: 'oil_filters_station', cost: '450', detailed: false, labor: '', partsAmt: '', consumables: '', chosen: [] };

const quick = buildJobs([base], false)[0];
assert.equal(quick.items.filter((i) => i.type === 'labor').length, 1); // exactly one labor line, as save_visit requires
assert.equal(jobTotal(base), 450);
assert.equal(quick.items.reduce((s, i) => s + i.total, 0), 450);

const free = buildJobs([{ ...base, cost: '', jobTypeId: undefined, customName: 'شغلانة غريبة' }], true)[0];
assert.equal(free.custom_name, 'شغلانة غريبة');
assert.equal(free.items.length, 1); // no cost: only the zero labor line

const det: DraftJob = { ...base, detailed: true, labor: '100', partsAmt: '300', consumables: '50', chosen: [{ id: 'p1', name_en: 'Oil filter', name_ar: 'فلتر زيت' }, { id: 'p2', name_en: 'Drain washer', name_ar: 'وردة' }] };
const d = buildJobs([det], false)[0];
assert.equal(jobTotal(det), 450);
assert.equal(d.items.reduce((s, i) => s + i.total, 0), 450);
assert.equal(d.items.filter((i) => i.type === 'labor').length, 1);
assert.equal(d.items.find((i) => i.catalog_item_id === 'p1')?.total, 300);
const withLabor = buildJobs([{ ...base, cost: '450', labor: '100' }], false)[0]; // labor is inside the total
assert.equal(withLabor.items.find((i) => i.type === 'labor')?.total, 100);
assert.equal(withLabor.items.reduce((s, i) => s + i.total, 0), 450);
assert.equal(jobTotal({ ...base, cost: '', labor: '80' }), 80);
const arabicDigits = buildJobs([{ ...base, cost: '٤٥٠٫٥' }], false)[0]; // typed on an Arabic keyboard
assert.equal(arabicDigits.items.reduce((s, i) => s + i.total, 0), 450.5);

// Voice cards (Q146, Q152).
const card: MaintenanceRecord = { kind: 'maintenance', vehicleId: 'car', serviceType: 'Oil Change', title: '', odometer: 50000, cost: 600, date: null, location: '', parts: [{ name: 'فلتر زيت' }], intervalKm: 10000, intervalMonths: null, notes: '', photoUri: null };
const types = [{ id: 'st-oil', name_en: 'Oil Change', name_ar: 'تغيير زيت' }, { id: 'st-wash', name_en: 'Car Wash', name_ar: 'غسيل' }];
const catJobs = [{ id: 'job-oil', name_en: 'Oil change', name_ar: 'تغيير الزيت', specialist_key: 'oil_filters_station' }];
const mapped = fromVoiceCard(card, 'k', types, { 'st-oil': 'job-oil' }, catJobs);
assert.equal(mapped.jobTypeId, 'job-oil');
assert.equal(mapped.specialist, 'oil_filters_station');
const vj = buildJobs([mapped], true)[0];
assert.equal(vj.interval_km, 10000);
assert.equal(vj.items.find((i) => i.type === 'labor')?.total, 0); // total-only: labor 0
assert.equal(vj.items.filter((i) => i.type === 'other').length, 1);
assert.equal(vj.items.reduce((s, i) => s + i.total, 0), 600);
assert.equal(vj.items.find((i) => i.type === 'part')?.total, 0); // a spoken part is listed at 0
const unmapped = fromVoiceCard({ ...card, serviceType: 'Car Wash', title: 'غسيل وتلميع', intervalKm: null }, 'k2', types, { 'st-oil': 'job-oil' }, catJobs);
assert.equal(unmapped.jobTypeId, undefined);
assert.equal(buildJobs([unmapped], true)[0].custom_name, 'غسيل وتلميع');
assert.equal(unmapped.specialist, 'other');
assert.equal('interval_km' in buildJobs([unmapped], true)[0], false);
const unknown = fromVoiceCard({ ...card, serviceType: null, title: '', cost: null }, 'k3', types, {}, catJobs);
assert.equal(buildJobs([unknown], true)[0].items.filter((i) => i.type !== 'part').length, 1); // no cost: labor 0 only
const g = groupCards(
  [
    { vehicleId: 'a', date: null, location: '' },
    { vehicleId: 'a', date: '2026-12-03', location: '' },
    { vehicleId: 'a', date: '2026-12-03', location: 'Ahmed' },
    { vehicleId: 'b', date: '2026-12-03', location: '' },
    { vehicleId: 'a', date: '2026-12-03', location: 'ahmed ' },
  ],
  '2026-12-03',
);
assert.deepEqual(g.map((x) => x.length), [2, 2, 1]); // same car + day = one visit; a named workshop is its own visit
// BUG-004: opening the details (a suggested part, a cost field) keeps the total the user entered.
assert.equal(jobTotal(toDetailed({ ...base, cost: '900' })), 900);
assert.equal(jobTotal(toDetailed({ ...base, cost: '900', labor: '200' })), 900);
assert.equal(toDetailed({ ...base, cost: '900', labor: '200' }).partsAmt, '700');
assert.equal(jobTotal(toDetailed({ ...base, cost: '900', labor: '2000' })), 2000); // labour above the amount makes the total, as on step 2
assert.equal(toDetailed(det), det);
// Editing a saved job keeps its lines until a cost is touched.
const kept = [{ type: 'labor', name: 'L', total: 50 }, { type: 'part', name: 'P', total: 100, brand: 'Bosch' }];
assert.deepEqual(buildJobs([{ ...base, items: kept, extra: { notes: 'x' } }], false)[0].items, kept);
assert.equal(buildJobs([{ ...base, items: kept, extra: { notes: 'x' } }], false)[0].notes, 'x');
console.log('visitDraft ok');
