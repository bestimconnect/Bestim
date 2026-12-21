import * as Location from 'expo-location';

import { supabase } from './supabase';

const round = (n: number) => Math.round(n * 1000) / 1000; // about 100 m: enough for "where", too coarse for "which door"

/** Ask for the while-using permission (the phone shows its question only once). Returns whether we may read the position. */
export async function askLocation() {
  const cur = await Location.getForegroundPermissionsAsync();
  if (cur.granted) return true;
  return cur.canAskAgain ? (await Location.requestForegroundPermissionsAsync()).granted : false;
}

/**
 * After a record is saved: keep one rounded point for it, if the phone allows it (always on, Ahmed 2026-12-19: no in-app switch).
 * Never blocks or fails the save: it gives up after 5 seconds and swallows every error.
 * ponytail: a record saved offline is placed where the phone is when it syncs; add a point-at-tap queue if that matters.
 */
export async function recordLocation(kind: 'visit' | 'expense', recordId: string) {
  try {
    if (!(await askLocation())) return;
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }),
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]);
    const userId = (await supabase.auth.getSession()).data.session?.user.id;
    if (!pos || !userId) return;
    const { error } = await supabase.from('log_locations').insert({ user_id: userId, kind, record_id: recordId, lat: round(pos.coords.latitude), lng: round(pos.coords.longitude) });
    if (error) console.warn('location not saved', error.message); // L-21: a refused write must not be silent
    const cutoff = new Date(Date.now() - 365 * 86_400_000).toISOString(); // kept 12 months: this person's older points go on the next save
    await supabase.from('log_locations').delete().lt('created_at', cutoff);
  } catch (e) {
    console.warn('location not saved', e);
  }
}
