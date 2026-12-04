import { onlineManager, type QueryClient } from '@tanstack/react-query';

import { toast, toastError } from '@/components/Toast';
import { errorText } from './errors';
import i18n from './i18n';
import { supabase } from './supabase';

/** After a write: everything that shows records, readings, parts or costs reloads. */
export const refreshRecords = (qc: QueryClient) => {
  for (const key of ['vehicles', 'logs', 'expenses', 'log', 'log-corrections', 'visits', 'parts', 'tracked']) qc.invalidateQueries({ queryKey: [key] });
};

/**
 * Delete with Undo: the row leaves the cached lists at once, "Deleted · Undo" shows for 5 seconds, and the real delete is sent when it ends.
 * Undo cancels it. A failed delete puts the row back and says why.
 * A log's automatic expense leaves with it (the database deletes it too). A visit is soft-deleted (soft_delete_visit: 30 days in
 * Recently deleted); its one expense leaves with it.
 * ponytail: the delete lives in this timer, so closing the app inside the 5 seconds keeps the record (safe side). A refetch inside them can bring the row back early.
 */
export function removeRecord(qc: QueryClient, table: 'maintenance_logs' | 'expenses' | 'visits', id: string) {
  if (!onlineManager.isOnline()) return toastError(i18n.t('errors.network')); // Q45: deletes aren't queued; say so now, not after the Undo
  const before = ['logs', 'expenses', 'visits'].flatMap((key) => qc.getQueriesData({ queryKey: [key] }));
  for (const [key] of before)
    qc.setQueryData(key, (old: unknown) => (Array.isArray(old) ? old.filter((x) => x.id !== id && !(x.log_id === id && x.from_log) && x.visit_id !== id) : old));
  const restore = () => before.forEach(([key, data]) => qc.setQueryData(key, data));
  const timer = setTimeout(async () => {
    const { error } = table === 'visits' ? await supabase.rpc('soft_delete_visit', { p_visit_id: id }) : await supabase.from(table).delete().eq('id', id);
    if (error) {
      restore();
      toastError(errorText(error));
    }
    refreshRecords(qc);
  }, 5000);
  toast(i18n.t('capture.quick.deleted'), {
    label: i18n.t('capture.quick.undo'),
    onPress: () => {
      clearTimeout(timer);
      restore();
    },
  });
}
