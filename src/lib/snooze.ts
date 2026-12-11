import { addDays, format } from 'date-fns';
import { router } from 'expo-router';

import { toast, toastError } from '@/components/Toast';
import i18n from './i18n';
import { queryClient } from './queryClient';
import { supabase } from './supabase';

/** Snooze a part's reminder for a week (Q24): its tracked item's snoozed_until; `cancel` clears it (BUG-022). Tell the owner, and go back. Returns false (after a toast) on failure. */
export async function snoozePart(trackedId: string, back = true, cancel = false) {
  const until = cancel ? null : format(addDays(new Date(), 7), 'yyyy-MM-dd');
  const { error } = await supabase.from('tracked_items').update({ snoozed_until: until }).eq('id', trackedId);
  if (error) {
    toastError(i18n.t('reminders.snoozeFailed'));
    return false;
  }
  queryClient.invalidateQueries({ queryKey: ['parts'] });
  toast(i18n.t(cancel ? 'reminders.unsnoozed' : 'reminders.snoozed'));
  if (back) router.back();
  return true;
}
