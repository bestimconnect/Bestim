import { differenceInCalendarDays, format, parseISO, subDays } from 'date-fns';

/** Average distance per day over the last 90 days of readings (newest first). null with under 3 days of history or no growth. */
export function dailyAverage(readings: { reading: number; created_at: string }[], today = new Date()): number | null {
  const recent = readings.filter((r) => parseISO(r.created_at) >= subDays(today, 90));
  if (recent.length < 2) return null;
  const newest = recent[0];
  const oldest = recent[recent.length - 1];
  const days = differenceInCalendarDays(parseISO(newest.created_at), parseISO(oldest.created_at));
  const gained = newest.reading - oldest.reading;
  return days < 3 || gained <= 0 ? null : Math.round(gained / days);
}

type Due = { intervalKm: number | null; status: { remainingKm: number | null; remainingDays: number | null; urgency: number } };

/**
 * What comes first (L-23): the most urgent part, in the measure that is closer to due, km or days. null with nothing measured.
 * `moved`: how far the reading has gone since the parts were measured (km only; 0 = due now).
 */
export function nextService(parts: Due[], moved = 0): { km: number } | { days: number } | null {
  const [first] = [...parts].sort((a, b) => a.status.urgency - b.status.urgency);
  if (!first) return null;
  const { remainingKm: km, remainingDays: days, urgency } = first.status;
  // Same division as partStatus, so equal when km is the closer one.
  if (km != null && (days == null || (first.intervalKm && km / first.intervalKm <= urgency))) return { km: km - moved };
  return days == null ? null : { days };
}

type Car = { current_odometer: number; odometer_updated_at: string | null; odometer_unit: string };
/**
 * A new visit's reading checked before saving, with save_visit's own rules (20261203090200_save_visit_v3.sql), so the form says so
 * on the reading step instead of at Save (BUG-011) or only afterwards as a review tag (BUG-044).
 * 'lower': dated today (or later) and below the car's reading: the database refuses it.
 * 'odd': below a reading saved on or before that date, or more than 1,000 km (24 h) a day since the one before: saved, marked for review.
 * Dates are yyyy-MM-dd; visits are the car's live visits.
 */
export function readingCheck(km: number, date: string, today: string, car: Car, visits: { visit_date: string; odometer: number | null }[]): 'lower' | 'odd' | null {
  const carAt = car.odometer_updated_at ? format(parseISO(car.odometer_updated_at), 'yyyy-MM-dd') : null;
  if (date >= today && carAt && km < car.current_odometer) return 'lower';
  const before = visits.filter((v) => v.odometer != null && v.visit_date <= date).sort((a, b) => b.visit_date.localeCompare(a.visit_date));
  let prev = before[0] ? { km: before[0].odometer!, date: before[0].visit_date } : null;
  let max = before.length ? Math.max(...before.map((v) => v.odometer!)) : null;
  if (carAt && carAt <= date && (!prev || carAt >= prev.date)) {
    prev = { km: car.current_odometer, date: carAt };
    max = Math.max(max ?? 0, car.current_odometer);
  }
  if (max != null && km < max) return 'odd';
  if (prev && (km - prev.km) / Math.max(differenceInCalendarDays(parseISO(date), parseISO(prev.date)), 1) > (car.odometer_unit === 'h' ? 24 : 1000)) return 'odd';
  return null;
}
