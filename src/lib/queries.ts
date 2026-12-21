import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useSettings } from '@/stores/settingsStore';
import type { Tables } from '@/types/database';

import i18n from './i18n';
import { buildParts, type CarPart, type TrackedRow } from './parts';
import { useSession } from './session';
import { supabase } from './supabase';

// Shared query hooks (several screens read the same data). Keys: ['vehicles'], ['logs', vehicleId],
// ['parts', userId, vehicleId], ['visits', userId, vehicleId], ['service_types'], ['record_categories'], ['expenses', 'all']. After a write, invalidate
// through refreshRecords (src/lib/removeRecord.ts).

type Names = { name_en: string; name_ar: string };
/** The linked catalog model and brand names; null for a car typed by hand. */
export type CatalogJoin = (Names & { car_makes: Names | null }) | null;
export type Vehicle = Tables<'vehicles'> & { car_models: CatalogJoin };
export type ServiceType = Tables<'service_types'>;
export type RecordCategory = Tables<'record_categories'>;
/** A service with its subcategory and category; both null for a retired service (old logs still resolve it, pickers skip it). */
export type Service = ServiceType & { subcategory: RecordCategory | null; parentCategory: RecordCategory | null }; // (`category` is an old text column of service_types)
export type Log = Tables<'maintenance_logs'> & { service_types: ServiceType | null };
export type Part = CarPart; // one tracked item with its status (src/lib/parts.ts buildParts)
export type Expense = Tables<'expenses'> & { vehicles: Pick<Vehicle, 'id' | 'make' | 'model' | 'nickname' | 'car_models'> | null };

/** Select list that joins a vehicle's catalog model and brand names. */
export const CATALOG_JOIN = 'car_models(name_en, name_ar, car_makes(name_en, name_ar))';

/** What the owner sees as the car's name: nickname, else catalog brand + model in the app language, else the typed text. */
export function vehicleName(v: Pick<Vehicle, 'nickname' | 'make' | 'model' | 'car_models'>) {
  if (v.nickname) return v.nickname;
  const m = v.car_models;
  if (!m?.car_makes) return `${v.make} ${v.model}`;
  const k = i18n.language === 'ar' ? 'name_ar' : 'name_en';
  return `${m.car_makes[k]} ${m[k]}`;
}

/** The signed-in user's profile row. Key ['profile', userId]. */
export function useProfile() {
  const userId = useSession()?.user.id;
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId!).single();
      if (error) throw error;
      return data;
    },
  });
}

export function useVehicles() {
  return useQuery({
    queryKey: ['vehicles'],
    queryFn: async (): Promise<Vehicle[]> => {
      const { data, error } = await supabase
        .from('vehicles')
        .select(`*, ${CATALOG_JOIN}`)
        .is('locked_at', null) // Q184: a locked car is out of every list, picker, reminder and widget
        .order('is_primary', { ascending: false })
        .order('created_at');
      if (error) throw error;
      return data;
    },
  });
}

/** Cars locked after a plan ended (Q184): only listed, with a lock, on the car lists. Key ['vehicles', 'locked']. */
export function useLockedVehicles() {
  return useQuery({
    queryKey: ['vehicles', 'locked'],
    queryFn: async (): Promise<Vehicle[]> => {
      const { data, error } = await supabase.from('vehicles').select(`*, ${CATALOG_JOIN}`).not('locked_at', 'is', null).order('created_at');
      if (error) throw error;
      return data;
    },
  });
}

/** The vehicle Home shows and new logs go to: the user's pick, else the primary (first) one. */
export function useCurrentVehicle() {
  const vehicles = useVehicles();
  const id = useSettings((s) => s.currentVehicleId);
  const vehicle = vehicles.data?.find((v) => v.id === id) ?? vehicles.data?.[0] ?? null;
  return { ...vehicles, vehicle };
}

/** Expenses is set to "All cars" (only meaningful with two or more cars). */
export function useAllCars() {
  const all = useSettings((s) => s.expensesAll);
  const count = useVehicles().data?.length ?? 0;
  return all && count > 1;
}

export function useVehicle(id: string | undefined) {
  const vehicles = useVehicles();
  return { ...vehicles, vehicle: vehicles.data?.find((v) => v.id === id) ?? null };
}

export type CarMake = Names & { id: string; sort: number; car_models: (Names & { id: string; body_type: string })[] };

/** Every brand with its models, for the car pickers. Plain JSON because the query cache is persisted. */
export function useCarCatalog() {
  return useQuery({
    queryKey: ['car_catalog'],
    staleTime: 7 * 24 * 60 * 60 * 1000,
    queryFn: async (): Promise<CarMake[]> => {
      const { data, error } = await supabase
        .from('car_makes')
        .select('id, name_en, name_ar, sort, car_models(id, name_en, name_ar, body_type)')
        .order('sort')
        .order('name_en')
        .order('name_en', { referencedTable: 'car_models' });
      if (error) throw error;
      return data;
    },
  });
}

/** The whole record tree (categories, their subcategories) in one query, ordered by `sort`. Plain JSON because the cache is persisted. */
export function useRecordCategories() {
  return useQuery({
    queryKey: ['record_categories'],
    staleTime: 7 * 24 * 60 * 60 * 1000,
    queryFn: async (): Promise<RecordCategory[]> => {
      const { data, error } = await supabase.from('record_categories').select('*').order('sort');
      if (error) throw error;
      return data;
    },
  });
}

/** Every service (retired ones too, with `category_id` null), ordered category → subcategory → service. */
export function useServiceTypes() {
  const types = useQuery({
    queryKey: ['service_types'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('service_types').select('*').order('sort');
      if (error) throw error;
      return data;
    },
  });
  const tree = useRecordCategories().data;
  const data = useMemo((): Service[] | undefined => {
    if (!types.data) return undefined;
    const byId = new Map((tree ?? []).map((c) => [c.id, c]));
    const rank = (c: RecordCategory | null) => c?.sort ?? 1e9;
    return types.data
      .map((s) => {
        const subcategory = byId.get(s.category_id ?? '') ?? null;
        return { ...s, subcategory, parentCategory: byId.get(subcategory?.parent_id ?? '') ?? null };
      })
      .sort((a, b) => rank(a.parentCategory) - rank(b.parentCategory) || rank(a.subcategory) - rank(b.subcategory) || a.sort - b.sort);
  }, [types.data, tree]);
  return { ...types, data };
}

/** Odometer readings of a car (a trigger writes one whenever the reading changes), newest first. Under 'vehicles' so a reading change refreshes it. */
export function useOdometerReadings(vehicleId: string | undefined) {
  return useQuery({
    queryKey: ['vehicles', 'readings', vehicleId],
    enabled: !!vehicleId,
    queryFn: async () => {
      const { data, error } = await supabase.from('odometer_readings').select('*').eq('vehicle_id', vehicleId!).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

/** A car's tracked_items rows as buildParts reads them (useCarParts; the widgets fetch the other cars with it). */
export async function fetchTrackedRows(vehicleId: string): Promise<TrackedRow[]> {
  const { data, error } = await supabase
    .from('tracked_items')
    .select(
      'id, job_type_id, interval_km, interval_months, last_done_km, last_done_date, last_done_visit_id, snoozed_until, job_types(name_en, name_ar, system_id, default_interval_km, default_interval_months, systems(health_weight), service_type_job_map(service_types(name_en, sort, image_ok, image_soon, image_late))), catalog_items(name_en, name_ar, system_id, systems(health_weight))',
    )
    .eq('vehicle_id', vehicleId);
  if (error) throw error;
  return data;
}

/**
 * The car's parts from its tracked items (v2, docs/RECORD-BOOK-V2-DESIGN.md 3.11), most urgent first. The status is computed here, from the car's current reading, so a new reading shows at once and offline.
 * Key ['parts', userId, vehicleId]: a save or delete refreshes it (refreshRecords, the saveVisit default).
 */
export function useCarParts(vehicle: Vehicle | null | undefined) {
  const userId = useSession()?.user.id;
  const rows = useQuery({ queryKey: ['parts', userId, vehicle?.id], enabled: !!vehicle, queryFn: () => fetchTrackedRows(vehicle!.id) });
  return { ...rows, parts: vehicle && rows.data ? buildParts(vehicle, rows.data) : [] };
}

/** A part page's part: ?trackedId, or ?serviceTypeId from old links (delivered bell rows, the previous build's widgets) through service_type_job_map. */
export function useCarPart(vehicle: Vehicle | null | undefined, p: { trackedId?: string; serviceTypeId?: string }) {
  const { parts, isPending } = useCarParts(vehicle);
  const job = useServiceJobMap().data?.[p.serviceTypeId ?? ''];
  return { part: parts.find((x) => x.id === p.trackedId || (job && x.jobTypeId === job)), isPending };
}

/** One visit with its jobs and line items, by id (any of the user's cars; RLS hides deleted ones). */
export function useVisit(id: string | undefined) {
  const userId = useSession()?.user.id;
  const qc = useQueryClient();
  type Visit = Tables<'visits'> & { jobs: (Tables<'jobs'> & { line_items: Tables<'line_items'>[] })[] };
  return useQuery({
    queryKey: ['visits', userId, 'one', id],
    enabled: !!id,
    // A car's visit list (useVisits, same select) already holds it: show that at once, also offline where this fetch waits (BUG-035).
    placeholderData: () =>
      qc.getQueriesData<Visit[]>({ queryKey: ['visits', userId] }).flatMap(([k, d]) => (k.length === 3 && Array.isArray(d) ? d : [])).find((x) => x.id === id),
    queryFn: async () => {
      const { data, error } = await supabase.from('visits').select('*, jobs(*, line_items(*))').eq('id', id!).single();
      if (error) throw error;
      return data;
    },
  });
}

/** Old service type id → catalog job id (service_type_job_map): voice output and old links name a service type. Plain object (persisted as JSON). */
export function useServiceJobMap() {
  return useQuery({
    queryKey: ['service-job-map'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('service_type_job_map').select('service_type_id, job_type_id');
      if (error) throw error;
      return Object.fromEntries(data.map((r) => [r.service_type_id, r.job_type_id])) as Record<string, string>;
    },
  });
}

/** Soon/overdue parts that aren't snoozed: Home "today's priority", 09 overview, 21 "needs attention". */
export const needsAttention = (parts: Part[]) => parts.filter((p) => p.status.state !== 'ok' && !p.snoozedUntil);

/** Every fuel fill-up of one car, no date window, so consumption (src/lib/fuel.ts) uses the whole history. */
export function useFuelFills(vehicleId: string | undefined) {
  return useQuery({
    queryKey: ['expenses', 'fuel', vehicleId], // under ['expenses'], so every expense write refreshes it
    enabled: !!vehicleId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('id, amount, liters, odometer_reading, full_tank')
        .eq('vehicle_id', vehicleId!)
        .eq('category', 'fuel'); // incl. rows without litres or reading: fuelGap() tells the owner what is missing
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Expenses of all the user's vehicles, whole history, newest first. Filter by vehicle_id / date client-side
 * (the Expenses tab swipes through every month and year).
 * ponytail: the API returns at most 1000 rows (supabase/config.toml max_rows), newest first, so very old expenses of a heavy user
 * drop off the oldest end; page with .range() or load by period if anyone gets there.
 */
export function useExpenses() {
  return useQuery({
    queryKey: ['expenses', 'all'],
    queryFn: async (): Promise<Expense[]> => {
      const { data, error } = await supabase
        .from('expenses')
        .select(`*, vehicles(id, make, model, nickname, ${CATALOG_JOIN})`)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false }) // same day: the newest first (UX-09)
        .limit(1000);
      if (error) throw error;
      return data;
    },
  });
}

/** One expense by id (null when deleted). */
export function useExpense(id: string | undefined) {
  return useQuery({
    queryKey: ['expenses', 'one', id],
    enabled: !!id,
    queryFn: async (): Promise<Expense | null> => {
      const { data, error } = await supabase.from('expenses').select(`*, vehicles(id, make, model, nickname, ${CATALOG_JOIN})`).eq('id', id!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
