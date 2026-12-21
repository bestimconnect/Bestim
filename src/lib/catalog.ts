import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import type { CatalogJob, CatalogPart, CatalogSystem } from './catalogSearch';
import { supabase } from './supabase';

// The catalog on the phone (flow 14): job types and parts are kept in AsyncStorage with the server's catalog_version
// (20261123090000_catalog_version.sql), so search is instant and works offline. It refetches only when the version changes
// (or, if the version cannot be read, once a week). Public data, so it is not wiped on sign-out.
const KEY = 'catalogCache.v2'; // v2: parts carry their sub-system and group, plus the 16 systems (Phase 6B tree)
const WEEK = 7 * 24 * 60 * 60 * 1000;
type Cache = { version: number | null; at: number; jobs: CatalogJob[]; parts: CatalogPart[]; systems: CatalogSystem[] };

async function fetchAll<T>(table: 'job_types' | 'catalog_items' | 'systems', cols: string, order: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(cols).order(order).range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as T[]));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

const readVersion = async () => {
  const { data, error } = await supabase.from('catalog_meta').select('version').maybeSingle(); // table missing = migration not applied yet
  return error ? null : (data?.version ?? null);
};

export const useCatalog = create<{ jobs: CatalogJob[]; parts: CatalogPart[]; systems: CatalogSystem[]; ready: boolean; started: boolean; load: () => Promise<void> }>((set, get) => ({
  jobs: [],
  parts: [],
  systems: [],
  ready: false,
  started: false,
  load: async () => {
    if (get().started) return;
    set({ started: true });
    let cache: Cache | null = null;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      cache = raw ? (JSON.parse(raw) as Cache) : null;
    } catch {
      cache = null;
    }
    if (cache) set({ jobs: cache.jobs, parts: cache.parts, systems: cache.systems, ready: true });
    try {
      const version = await readVersion();
      const fresh = cache && cache.jobs.length > 0 && cache.parts.length > 0 && (version != null ? cache.version === version : Date.now() - cache.at < WEEK);
      if (fresh) return;
      const [jobs, parts, systems] = await Promise.all([
        fetchAll<CatalogJob>('job_types', 'id,name_en,name_ar,aliases,specialist_key,system_id,suggested_items,tracked,fuel_types', 'sort'),
        fetchAll<CatalogPart>('catalog_items', 'id,name_en,name_ar,aliases,system_id,subsystem,subsystem_ar,group_name,group_ar,item_type,fuel_types', 'name_en'),
        fetchAll<CatalogSystem>('systems', 'id,name_en,name_ar,sort', 'sort'),
      ]);
      set({ jobs, parts, systems, ready: true });
      if (!jobs.length || !parts.length) return; // an empty answer is not kept, so the next start asks again
      await AsyncStorage.setItem(KEY, JSON.stringify({ version, at: Date.now(), jobs, parts, systems } satisfies Cache));
    } catch {
      set({ started: false, ready: get().ready }); // offline or failed: use what we have, try again next time
    }
  },
}));
