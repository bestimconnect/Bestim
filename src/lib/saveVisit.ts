import { recordLocation } from './location';
import { supabase } from './supabase';

// Saving a visit (flow 14) is a TanStack mutation default, like saveLog: written offline it is paused, kept on the phone
// and sent when the connection is back. client_id (made once per save press) lets save_visit spot a retry of a save that already landed.

// An edit sends a saved line back as it was (brand, part number …), so those fields ride along untouched.
export type VisitItem = { type: string; catalog_item_id?: string | null; name: string; qty?: number; total: number; [field: string]: unknown };
/** interval_km / interval_months: this car's interval for the job (voice "every 6 months"); save_visit writes it to the tracked item. */
export type VisitJob = { specialist_key: string; job_type_id?: string; custom_name?: string; interval_km?: number | null; interval_months?: number | null; items: VisitItem[]; [field: string]: unknown };
/** id = edit that visit (after 24 h it needs `reason`, else the error needs_reason). photos = receipts it already has (kept on edit). */
export type SaveVisitInput = {
  id?: string;
  client_id?: string;
  source?: 'voice' | 'manual';
  reason?: string;
  vehicle_id: string;
  visit_date: string;
  odometer: number | null;
  workshop_name: string;
  workshop_phone: string;
  notes: string;
  photos?: string[];
  /** New receipt photo(s) to upload; voice "save all" sends every card's photo of the merged visit (Q159). */
  photoUri: string | string[] | null;
  jobs: VisitJob[];
};

export const SAVE_VISIT_KEY = ['saveVisit'] as const;

/** Returns the new visit's id (for Undo). Errors: lower_reading, labor_required, jobs_required come from the database. */
export async function saveVisit(d: SaveVisitInput): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error('Not signed in');
  const added: string[] = [];
  for (const uri of [d.photoUri ?? []].flat()) {
    const path = `${userId}/${Date.now()}-${added.length}.jpg`;
    const body = await (await fetch(uri)).arrayBuffer();
    const { error } = await supabase.storage.from('receipts').upload(path, body, { contentType: 'image/jpeg' });
    if (error) {
      if (added.length) await supabase.storage.from('receipts').remove(added);
      throw error;
    }
    added.push(path);
  }
  const { photoUri: _p, ...rest } = d;
  const { data: id, error } = await supabase.rpc('save_visit', { p: { ...rest, photos: [...(d.photos ?? []), ...added] } as never });
  if (error) {
    if (added.length) await supabase.storage.from('receipts').remove(added);
    if (error.code === '23505' && d.client_id) return d.client_id; // two tries raced and the other one saved it
    throw error;
  }
  if (!d.id) recordLocation('visit', id); // a new visit only; not awaited
  return id;
}
