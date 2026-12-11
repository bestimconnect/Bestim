import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';

import { useServiceJobMap, useServiceTypes } from './queries';
import { supabase } from './supabase';
import { useSession } from './session';

// v2 Services data (flow 12): reference tables are read once and kept; visits are per car (parts: useCarParts in queries.ts).

/** A failed read throws, so it is retried instead of being kept (and persisted) as an empty list (BUG-063). */
export const rowsOrThrow = <T,>({ data, error }: { data: T[] | null; error: unknown }) => {
  if (error) throw error;
  return data ?? [];
};
// An empty list cached by an older build is fetched again instead of being kept for good.
const keepFilled = (q: { state: { data?: unknown[] } }) => (q.state.data?.length ? Infinity : 0);

export const useSystems = () =>
  useQuery({ queryKey: ['v2-systems'], staleTime: keepFilled, queryFn: async () => rowsOrThrow(await supabase.from('systems').select('*').order('sort')) });

export const useSpecialists = () =>
  useQuery({ queryKey: ['v2-specialists'], staleTime: keepFilled, queryFn: async () => rowsOrThrow(await supabase.from('specialists').select('*').order('sort')) });

export const useJobTypes = () =>
  useQuery({ queryKey: ['v2-job-types'], staleTime: keepFilled, queryFn: async () => rowsOrThrow(await supabase.from('job_types').select('id,name_en,name_ar,specialist_key,system_id,tracked').order('sort')) });

/** Live visits of a car (RLS hides soft-deleted ones), newest first, each with its jobs and line items. */
export function useVisits(vehicleId: string | undefined) {
  const userId = useSession()?.user.id;
  return useQuery({
    queryKey: ['visits', userId, vehicleId],
    enabled: !!vehicleId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('visits')
        .select('*, jobs(*, line_items(*))')
        .eq('vehicle_id', vehicleId!)
        .order('visit_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Every live visit of a car, no cap (export and share count), with job names and corrections; paged past max_rows. */
export function useAllVisits(vehicleId: string | undefined) {
  const userId = useSession()?.user.id;
  return useQuery({
    queryKey: ['visits', userId, vehicleId, 'all'],
    enabled: !!vehicleId,
    queryFn: async () => {
      const out = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from('visits')
          .select('*, jobs(*, job_types(name_ar, name_en), line_items(*)), visit_corrections(id)')
          .eq('vehicle_id', vehicleId!)
          .order('visit_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(from, from + 999);
        if (error) throw error;
        out.push(...(data ?? []));
        if ((data?.length ?? 0) < 1000) return out;
      }
    },
  });
}

export type Visit = NonNullable<ReturnType<typeof useVisits>['data']>[number];

/** The visits that did a part (its job; a catalog-part item: the visit that last did it), newest first. */
export const partVisits = (visits: Visit[], part: { jobTypeId: string | null; lastVisitId: string | null }) =>
  visits.filter((v) => (part.jobTypeId && v.jobs.some((j) => j.job_type_id === part.jobTypeId)) || v.id === part.lastVisitId);

/** Money split of a visit: labor, parts, consumables, everything else (the same split the visit's expense stores). */
export function visitTotals(v: Visit) {
  const out = { labor: 0, parts: 0, consumables: 0, other: 0, total: 0 };
  for (const j of v.jobs) for (const li of j.line_items) {
    const k = li.type === 'labor' ? 'labor' : li.type === 'part' ? 'parts' : li.type === 'consumable' ? 'consumables' : 'other';
    out[k] += Number(li.total);
    out.total += Number(li.total);
  }
  return out;
}

export const bilingual = (x: { name_en: string; name_ar: string }, arabic: boolean) => (arabic ? x.name_ar : x.name_en);

/** List rows of a visit: its name (the jobs, " + ") and the picture of its first job (the service type PartArt draws, via service_type_job_map). */
export function useVisitLabel(arabic: boolean) {
  const jobTypes = useJobTypes().data ?? [];
  const map = useServiceJobMap().data ?? {};
  const types = useServiceTypes().data ?? [];
  const art = new Map<string, string>();
  for (const st of types) if (map[st.id] && !art.has(map[st.id])) art.set(map[st.id], st.name_en);
  const jobs = (v: { jobs: { job_type_id: string | null; custom_name: string | null; sort: number }[] }) => [...v.jobs].sort((a, b) => a.sort - b.sort);
  return {
    title: (v: Parameters<typeof jobs>[0]) =>
      jobs(v).map((j) => { const jt = jobTypes.find((x) => x.id === j.job_type_id); return jt ? bilingual(jt, arabic) : (j.custom_name ?? '—'); }).join(' + '),
    art: (v: Parameters<typeof jobs>[0]) => art.get(jobs(v)[0]?.job_type_id ?? '') ?? null,
    jobArt: (jobTypeId: string | null) => art.get(jobTypeId ?? '') ?? null,
  };
}

/** Ids of the user's visits that have a correction (the "corrected" trust label, Q98). Plain array: persisted as JSON. */
export function useCorrectedVisits() {
  const userId = useSession()?.user.id;
  return useQuery({
    queryKey: ['visits', userId, 'corrected'],
    queryFn: async () => {
      const { data, error } = await supabase.from('visit_corrections').select('visit_id');
      if (error) throw error;
      return [...new Set(data.map((r) => r.visit_id))];
    },
  });
}

/**
 * "Search a part" is a picker: the caller says what to do with the chosen job or part. Services uses it to filter visits;
 * the manual add flow (flow 14) reuses it to start a record.
 */
export type CatalogPick = { kind: 'job' | 'item'; id: string; name_en: string; name_ar: string };
/** `pops` = screens to close before onPick runs: 2 from Services (browse + search), 1 when browse was opened directly. */
export const usePartSearch = create<{ vehicleId?: string; pops: number; onPick: (p: CatalogPick) => void }>(() => ({ pops: 2, onPick: () => {} }));
