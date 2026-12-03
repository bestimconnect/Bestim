// The Car log: maintenance visits, running costs and odometer readings of one car as one newest-first timeline.
// Pure (no RN imports) so `node --experimental-strip-types src/lib/carLog.check.ts` can run it.

export type Kind = 'all' | 'maintenance' | 'cost' | 'reading';
type Visit = { visit_date: string; created_at: string; odometer: number | null; jobs: { job_type_id: string | null }[] };
type Cost = { expense_date: string; created_at: string; category: string; from_log: boolean; visit_id: string | null };
type Reading = { created_at: string; reading: number };
type Cat = { id: string; parent_id: string | null; expense_code: string | null };
type Svc = { id: string; category_id: string | null };

export type Entry<V, C, R> =
  | { type: 'visit'; date: string; at: string; item: V }
  | { type: 'cost'; date: string; at: string; item: C }
  | { type: 'reading'; date: string; at: string; item: R };

/**
 * What a filter (a category, a subcategory or a service id) lets through: catalog jobs (through service_type_job_map, `jobOf`)
 * and cost categories. ponytail: a job no service type maps to is only listed unfiltered; filter by system when Phase 3 redoes the sheet.
 */
export function scopeOf(id: string | null, cats: Cat[], services: Svc[], jobOf: Record<string, string>) {
  if (!id) return null;
  const jobs = (ids: string[]) => new Set(ids.flatMap((s) => (jobOf[s] ? [jobOf[s]] : [])));
  if (services.some((s) => s.id === id)) return { jobs: jobs([id]), codes: new Set<string>() };
  const top = cats.find((c) => c.id === id && !c.parent_id);
  const subs = cats.filter((c) => c.id === id || (top && c.parent_id === top.id));
  return {
    jobs: jobs(services.filter((s) => subs.some((c) => c.id === s.category_id)).map((s) => s.id)),
    codes: new Set(subs.flatMap((c) => (c.expense_code ? [c.expense_code] : []))),
  };
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA'); // the owner's local day

export function carLog<V extends Visit, C extends Cost, R extends Reading>(
  visits: V[],
  costs: C[],
  readings: R[],
  kind: Kind,
  scope: ReturnType<typeof scopeOf>,
): Entry<V, C, R>[] {
  const out: Entry<V, C, R>[] = [];
  if (kind === 'all' || kind === 'maintenance')
    for (const v of visits)
      if (!scope || v.jobs.some((j) => j.job_type_id && scope.jobs.has(j.job_type_id))) out.push({ type: 'visit', date: v.visit_date, at: v.created_at, item: v });
  // A visit's cost (and an old log's) is already part of that visit's row.
  if (kind === 'all' || kind === 'cost')
    for (const c of costs) if (!c.from_log && !c.visit_id && (!scope || scope.codes.has(c.category))) out.push({ type: 'cost', date: c.expense_date, at: c.created_at, item: c });
  // A reading has no category; and the reading a visit leaves on the same day is that visit's own.
  if (!scope && (kind === 'all' || kind === 'reading'))
    for (const r of readings)
      if (!visits.some((v) => v.odometer === r.reading && v.visit_date === day(r.created_at))) out.push({ type: 'reading', date: day(r.created_at), at: r.created_at, item: r });
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}
