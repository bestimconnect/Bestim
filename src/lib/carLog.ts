// The Car log: maintenance visits, running costs and odometer readings of one car as one newest-first timeline.
// Pure (no RN imports) so `node --experimental-strip-types src/lib/carLog.check.ts` can run it.

export type Kind = 'all' | 'maintenance' | 'cost' | 'reading';
type Visit = { visit_date: string; created_at: string; odometer: number | null; jobs: { job_type_id: string | null }[] };
type Cost = { expense_date: string; created_at: string; category: string; from_log: boolean; visit_id: string | null };
type Reading = { created_at: string; reading: number };
export type Entry<V, C, R> =
  | { type: 'visit'; date: string; at: string; item: V }
  | { type: 'cost'; date: string; at: string; item: C }
  | { type: 'reading'; date: string; at: string; item: R };

/**
 * What a filter lets through. `s<n>`: visits with a job of system n; `s0`: whole-car and own-named jobs (no system), so every
 * job sits under one filter. `c<code>`: running costs of that category. `systemOf` maps a catalog job to its system.
 */
export function scopeOf(id: string | null, systemOf: Record<string, number | null>) {
  if (!id) return null;
  const sys = id[0] === 's' ? Number(id.slice(1)) : null;
  return {
    job: (j: { job_type_id: string | null }) => sys != null && (systemOf[j.job_type_id ?? ''] ?? 0) === sys,
    codes: new Set(id[0] === 'c' ? [id.slice(1)] : []),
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
      if (!scope || v.jobs.some(scope.job)) out.push({ type: 'visit', date: v.visit_date, at: v.created_at, item: v });
  // A visit's cost (and an old log's) is already part of that visit's row.
  if (kind === 'all' || kind === 'cost')
    for (const c of costs) if (!c.from_log && !c.visit_id && (!scope || scope.codes.has(c.category))) out.push({ type: 'cost', date: c.expense_date, at: c.created_at, item: c });
  // A reading has no category; and the reading a visit leaves on the same day is that visit's own.
  if (!scope && (kind === 'all' || kind === 'reading'))
    for (const r of readings)
      if (!visits.some((v) => v.odometer === r.reading && v.visit_date === day(r.created_at))) out.push({ type: 'reading', date: day(r.created_at), at: r.created_at, item: r });
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}
