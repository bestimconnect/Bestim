import { addMonths, differenceInCalendarDays, format, parseISO } from 'date-fns';

// The one parts calculation in the app (docs/RECORD-BOOK-V2-DESIGN.md 3.11). A part's status comes from the last time it was
// done + its interval. Thresholds: decisions.md Q10, plus "soon" at 30% left like the server's item_health
// (scripts/check-health-parity.mjs compares the two on DEV).
// v1 parts: a service type with a log (latestPerType). v2 parts: a car's tracked items (buildParts).
// Pure (no RN imports) so `node --experimental-strip-types src/lib/parts.check.ts` can run it.

export type Unit = 'km' | 'mi' | 'h';
export type PartState = 'ok' | 'soon' | 'overdue';

export const SOON_DISTANCE: Record<Unit, number> = { km: 1000, mi: 1000, h: 1000 }; // same 1,000 as item_health (cars only since 2026-10-10)
export const SOON_DAYS = 30;

export type PartInput = {
  odometer: number; // vehicle's current reading
  unit: Unit;
  lastReading: number | null; // reading on the latest log of this type
  lastDate: string | null; // ISO date it was last done; null = not known (a tracked item typed without a date)
  intervalKm: number | null;
  intervalMonths: number | null;
  today?: Date;
};

export type PartStatus = {
  state: PartState;
  remainingKm: number | null; // negative = overdue by that much
  remainingDays: number | null;
  dueOdometer: number | null;
  dueDate: string | null;
  urgency: number; // smallest remaining fraction of the interval; sort ascending (overdue < 0 first)
};

/** null when the part has no interval to measure against (never listed, Q10). */
export function partStatus(p: PartInput): PartStatus | null {
  const today = p.today ?? new Date();
  const hasKm = p.intervalKm != null && p.lastReading != null;
  const hasDays = p.intervalMonths != null && p.lastDate != null;
  if (!hasKm && !hasDays) return null;

  const dueOdometer = hasKm ? p.lastReading! + p.intervalKm! : null;
  const remainingKm = dueOdometer != null ? dueOdometer - p.odometer : null;

  const last = hasDays ? parseISO(p.lastDate!) : null;
  const due = last ? addMonths(last, p.intervalMonths!) : null;
  const remainingDays = due ? differenceInCalendarDays(due, today) : null;

  const fractions = [
    remainingKm != null ? remainingKm / p.intervalKm! : Infinity,
    due ? remainingDays! / Math.max(differenceInCalendarDays(due, last!), 1) : Infinity,
  ];
  const urgency = Math.min(...fractions);
  // v2: "Due soon" also at 30% health or less (same rule as the server's item_health), besides 1,000 km / 30 days.
  const state: PartState =
    (remainingKm != null && remainingKm <= 0) || (remainingDays != null && remainingDays <= 0)
      ? 'overdue'
      : (remainingKm != null && remainingKm <= SOON_DISTANCE[p.unit]) || (remainingDays != null && remainingDays <= SOON_DAYS)
        ? 'soon'
        : urgency <= 0.3
          ? 'soon'
          : 'ok';

  return {
    state,
    remainingKm,
    remainingDays,
    dueOdometer,
    dueDate: due ? format(due, 'yyyy-MM-dd') : null, // local date; toISOString() would shift a day east of UTC
    urgency,
  };
}

/** Latest log per service type (logs must be sorted newest first). */
export function latestPerType<T extends { service_type_id: string | null }>(logs: T[]): T[] {
  const seen = new Set<string>();
  return logs.filter((l) => l.service_type_id != null && !seen.has(l.service_type_id) && seen.add(l.service_type_id));
}

/** How much of the interval is used (0..1), whether it is past due, and which measure is closer to due. */
export function lifeFraction(s: PartStatus, intervalKm: number | null): { used: number; over: boolean; by: 'km' | 'days' } {
  const kmLeft = s.remainingKm != null && intervalKm ? s.remainingKm / intervalKm : Infinity;
  return {
    used: Math.min(Math.max(1 - s.urgency, 0), 1),
    over: s.state === 'overdue',
    by: kmLeft <= s.urgency ? 'km' : 'days', // same division as partStatus, so equal when km is the closer one
  };
}

/** A tracked_items row as useCarParts selects it (src/lib/queries.ts): the item, its job or catalog part, system weight, picture. */
export type TrackedRow = {
  id: string;
  job_type_id: string | null;
  interval_km: number | null;
  interval_months: number | null;
  last_done_km: number | null;
  last_done_date: string | null;
  last_done_visit_id: string | null;
  snoozed_until: string | null;
  job_types: {
    name_en: string; name_ar: string; system_id: number | null; default_interval_km: number | null; default_interval_months: number | null;
    systems: { health_weight: number } | null;
    service_type_job_map: { service_types: { name_en: string; sort: number; image_ok?: string | null; image_soon?: string | null; image_late?: string | null } | null }[]; // images: the widgets' catalog pictures
  } | null;
  catalog_items: { name_en: string; name_ar: string; system_id: number | null; systems: { health_weight: number } | null } | null;
};

/** A car's part (v2): one tracked item with its status. `art` = the service type name PartArt draws (via service_type_job_map). */
export type CarPart = {
  id: string;
  jobTypeId: string | null;
  name_en: string;
  name_ar: string;
  art: string | null;
  systemId: number | null;
  weight: number;
  intervalKm: number | null;
  intervalMonths: number | null;
  lastKm: number | null;
  lastDate: string | null;
  lastVisitId: string | null;
  status: PartStatus;
  snoozedUntil: string | null;
};

/** Tracked items → parts with a status (no interval or never done = not listed, Q10), most urgent first. */
export function buildParts(vehicle: { current_odometer: number; odometer_unit: string }, rows: TrackedRow[], today = new Date()): CarPart[] {
  const day = format(today, 'yyyy-MM-dd');
  const parts: CarPart[] = [];
  for (const r of rows) {
    const named = r.job_types ?? r.catalog_items;
    if (!named) continue;
    const intervalKm = (r.interval_km ?? r.job_types?.default_interval_km) || null; // 0 = this car is not reminded by km
    const intervalMonths = (r.interval_months ?? r.job_types?.default_interval_months) || null;
    const status = partStatus({
      odometer: vehicle.current_odometer,
      unit: vehicle.odometer_unit as Unit,
      lastReading: r.last_done_km,
      lastDate: r.last_done_date,
      intervalKm,
      intervalMonths,
      today,
    });
    if (!status) continue;
    const art = [...(r.job_types?.service_type_job_map ?? [])].sort((a, b) => (a.service_types?.sort ?? 0) - (b.service_types?.sort ?? 0))[0];
    parts.push({
      id: r.id,
      jobTypeId: r.job_type_id,
      name_en: named.name_en,
      name_ar: named.name_ar,
      art: art?.service_types?.name_en ?? null,
      systemId: named.system_id,
      weight: named.systems?.health_weight ?? 1,
      intervalKm,
      intervalMonths,
      lastKm: r.last_done_km,
      lastDate: r.last_done_date,
      lastVisitId: r.last_done_visit_id,
      status,
      snoozedUntil: r.snoozed_until && r.snoozed_until > day ? r.snoozed_until : null,
    });
  }
  return parts.sort((a, b) => a.status.urgency - b.status.urgency);
}
