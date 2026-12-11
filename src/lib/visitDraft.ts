import { num } from './numberInput.ts';
import type { VisitItem, VisitJob } from './saveVisit.ts';
import type { MaintenanceRecord } from './voiceRecords.ts';

// The one draft for a visit (flow 14): manual entry and voice cards fill it, save_visit saves it. Pure helpers, so
// `node --experimental-strip-types src/lib/visitDraft.check.ts` runs them.

export type DraftJob = {
  key: string;
  jobTypeId?: string;
  customName?: string;
  nameEn: string;
  nameAr: string;
  specialist: string;
  cost: string; // quick form: one total
  detailed: boolean; // "Add details" was used: labor / parts / consumables replace the single total
  labor: string;
  partsAmt: string;
  consumables: string;
  chosen: { id: string; name_en: string; name_ar: string }[]; // suggested items ticked in Details
  intervalKm?: number | null; // voice "every 10,000 km": this car's interval for the job
  intervalMonths?: number | null;
  spoken?: { name: string }[]; // parts named in a voice note: part lines at 0 (the cost is one total, Q146)
  items?: VisitItem[]; // a saved job being edited: its lines as they are, until a cost field is touched
  extra?: Record<string, unknown>; // a saved job's other fields (specialist_name, position, notes), sent back unchanged
};

// Quick form: "total paid" with an optional "of which labor" (the labor sits inside the total; a labor bigger than the total makes the total).
export const jobTotal = (j: DraftJob) => (j.detailed ? num(j.labor) + num(j.partsAmt) + num(j.consumables) : Math.max(num(j.cost), num(j.labor)));

/** Quick → detailed (step 4's fields or a suggested part): labour stays and the rest of the total becomes the parts amount, so the total doesn't move (BUG-004). */
export function toDetailed(j: DraftJob): DraftJob {
  if (j.detailed) return j;
  const rest = Math.max(0, num(j.cost) - num(j.labor));
  return { ...j, detailed: true, partsAmt: rest ? String(rest) : '', consumables: '' };
}

/** save_visit wants exactly one labor line per job (0 allowed). A total-only job is labor 0 plus one "other" line holding the total (decision Q146). */
export function jobItems(j: DraftJob, arabic: boolean): VisitItem[] {
  const name = arabic ? j.nameAr : j.nameEn;
  if (j.items) return j.items;
  if (!j.detailed) {
    const rest = jobTotal(j) - num(j.labor); // what was paid besides labor: parts and materials, one line named after the job
    const spoken = (j.spoken ?? []).map((x) => ({ type: 'part', name: x.name, total: 0 }));
    return [{ type: 'labor', name: arabic ? 'مصنعية' : 'Labor', total: num(j.labor) }, ...(rest > 0 ? [{ type: 'other', name, total: rest }] : []), ...spoken];
  }
  const items: VisitItem[] = [{ type: 'labor', name: arabic ? 'مصنعية' : 'Labor', total: num(j.labor) }];
  const rest = num(j.partsAmt); // the parts amount sits on the first ticked part (or one general line); the others are listed at 0
  if (j.chosen.length) j.chosen.forEach((c, i) => items.push({ type: 'part', catalog_item_id: c.id, name: arabic ? c.name_ar : c.name_en, total: i === 0 ? rest : 0 }));
  else if (rest > 0) items.push({ type: 'part', name: arabic ? 'قطع' : 'Parts', total: rest });
  if (num(j.consumables) > 0) items.push({ type: 'consumable', name: arabic ? 'مستهلكات' : 'Consumables', total: num(j.consumables) });
  return items;
}

export const buildJobs = (jobs: DraftJob[], arabic: boolean): VisitJob[] =>
  jobs.map((j) => ({
    ...j.extra,
    specialist_key: j.specialist,
    ...(j.intervalKm != null || j.intervalMonths != null ? { interval_km: j.intervalKm ?? null, interval_months: j.intervalMonths ?? null } : {}),
    ...(j.jobTypeId ? { job_type_id: j.jobTypeId } : { custom_name: j.customName ?? (arabic ? j.nameAr : j.nameEn) }),
    items: jobItems(j, arabic),
  }));

type Named = { id: string; name_en: string; name_ar: string };
type CatalogJobLike = Named & { specialist_key: string };

/** A voice maintenance card → a job (Q146): its service type through service_type_job_map, else a custom job named after the card. */
export function fromVoiceCard(card: MaintenanceRecord, key: string, types: Named[], map: Record<string, string>, jobs: CatalogJobLike[]): DraftJob {
  const st = types.find((s) => s.name_en === card.serviceType);
  const job = st ? jobs.find((j) => j.id === map[st.id]) : undefined;
  const custom = card.title || st?.name_ar || st?.name_en || '';
  return {
    key,
    ...(job ? { jobTypeId: job.id, nameEn: job.name_en, nameAr: job.name_ar } : { customName: custom, nameEn: card.title || st?.name_en || custom, nameAr: custom }),
    specialist: job?.specialist_key ?? 'other',
    cost: card.cost != null ? String(card.cost) : '',
    detailed: false,
    labor: '',
    partsAmt: '',
    consumables: '',
    chosen: [],
    intervalKm: card.intervalKm,
    intervalMonths: card.intervalMonths,
    spoken: card.parts,
  };
}

/** Q152: cards of one car on one day are one visit, one visit per workshop. A card without a date is today's. Order kept. */
export function groupCards<T extends { vehicleId: string; date: string | null; location: string }>(cards: T[], today: string): T[][] {
  const groups = new Map<string, T[]>();
  for (const c of cards) {
    const k = [c.vehicleId, c.date ?? today, c.location.trim().toLowerCase()].join('|');
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  return [...groups.values()];
}
