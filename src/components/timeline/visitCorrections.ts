import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { useTranslation } from 'react-i18next';

import { useServiceTypes } from '@/lib/queries';
import { bilingual, useJobTypes } from '@/lib/services';
import { supabase } from '@/lib/supabase';

// A visit's corrections (Q98, design 3.2): each row keeps the visit before and after (visit_snapshot), or one old log field
// (copied from log_corrections). Shown as "field: was → now" for the fields that changed.
const LABEL: Record<string, string> = {
  visit_date: 'log.corrections.fields.service_date',
  service_date: 'log.corrections.fields.service_date',
  odometer: 'log.corrections.fields.odometer_reading',
  odometer_reading: 'log.corrections.fields.odometer_reading',
  workshop_name: 'log.corrections.fields.location',
  location: 'log.corrections.fields.location',
  workshop_phone: 'services.phone',
  notes: 'log.corrections.fields.description',
  description: 'log.corrections.fields.description',
  jobs: 'log.corrections.fields.service_type_id',
  service_type_id: 'log.corrections.fields.service_type_id',
  title: 'log.corrections.fields.title',
  cost: 'log.corrections.fields.cost',
  interval_km: 'log.corrections.fields.interval_km',
  photos: 'tl.receipt',
  total: 'log.corrections.fields.cost',
  job_details: 'log.corrections.fields.details',
};

type SnapItem = { total?: number | string | null; name?: string | null; qty?: number | null; brand?: string | null; part_number?: string | null };
type SnapJob = { job_type_id?: string; custom_name?: string; specialist_name?: string | null; position?: string | null; notes?: string | null; items?: (SnapItem & Record<string, unknown>)[] };

/**
 * BUG-080: a visit snapshot's `jobs` holds names, amounts and details at once, so a price change showed as "service type: X → X".
 * Split it into what a reader can compare: the job names (`jobs`), the visit total (`total`), and the rest of each job (`job_details`).
 */
export function splitJobs(o: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(o.jobs)) return o;
  const jobs = o.jobs as SnapJob[];
  const items = jobs.flatMap((j) => j.items ?? []);
  return {
    ...o,
    jobs: jobs.map((j) => ({ job_type_id: j.job_type_id, custom_name: j.custom_name })),
    total: items.reduce((s, i) => s + Number(i.total ?? 0), 0),
    job_details: jobs.map(({ items: li, ...j }) => ({ ...j, items: (li ?? []).map(({ total: _t, unit_price: _p, ...i }) => i) })),
  };
}

export type Change = { field: string; label: string; was: string; now: string };

export function useVisitCorrections(id: string | undefined, unit: string) {
  const { t, i18n } = useTranslation();
  const arabic = i18n.language === 'ar';
  const jobTypes = useJobTypes().data ?? [];
  const types = useServiceTypes().data ?? [];
  const q = useQuery({
    queryKey: ['visits', 'corrections', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from('visit_corrections').select('id, reason, before, after, corrected_at').eq('visit_id', id!).order('corrected_at');
      if (error) throw error;
      return data;
    },
  });
  const show = (field: string, v: unknown): string => {
    if (v == null || v === '') return '—';
    if (field === 'jobs' && Array.isArray(v))
      return v.map((j: { job_type_id?: string; custom_name?: string }) => { const jt = jobTypes.find((x) => x.id === j.job_type_id); return jt ? bilingual(jt, arabic) : (j.custom_name ?? '—'); }).join(' + ') || '—';
    if (field === 'photos' && Array.isArray(v)) return String(v.length);
    if (field === 'service_type_id') { const s = types.find((x) => x.id === v); return s ? bilingual(s, arabic) : String(v); }
    if (field === 'odometer' || field === 'odometer_reading' || field === 'interval_km') return `${Number(v).toLocaleString('en-US')} ${unit}`;
    if (field === 'cost' || field === 'total') return t('log.egp', { cost: Number(v).toLocaleString('en-US') });
    if (field === 'job_details' && Array.isArray(v))
      return (v as SnapJob[]).map((j) => [j.specialist_name, j.position, ...(j.items ?? []).map((i) => [i.name, i.qty && i.qty !== 1 ? `×${i.qty}` : null, i.brand, i.part_number].filter(Boolean).join(' ')), j.notes].filter(Boolean).join('، ')).filter(Boolean).join(' + ') || '—';
    if (field === 'visit_date' || field === 'service_date') return format(parseISO(String(v)), 'd MMMM yyyy', { locale: arabic ? ar : enUS });
    return String(v);
  };
  const rows = (q.data ?? []).map((r) => {
    const before = splitJobs((r.before ?? {}) as Record<string, unknown>);
    const after = splitJobs((r.after ?? {}) as Record<string, unknown>);
    const changes: Change[] = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((f) => LABEL[f] && JSON.stringify(before[f]) !== JSON.stringify(after[f]))
      .map((f) => ({ field: f, label: t(LABEL[f] as never), was: show(f, before[f]), now: show(f, after[f]) }))
      .filter((c) => c.was !== c.now); // a change in a part nobody reads (an id, the line order) isn't "X → X"
    return { id: r.id, reason: r.reason, at: r.corrected_at, changes };
  });
  return { ...q, rows };
}
