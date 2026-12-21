import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { toastError } from '@/components/Toast';
import { upgradeOnLimitError } from './entitlements';
import i18n from './i18n';
import { syncNotifications } from './notifications';
import { SAVE_LOG_KEY, saveLog } from './saveLog';
import { SAVE_VISIT_KEY, saveVisit } from './saveVisit';
import { supabase } from './supabase';

// Offline (screens 47/48, decisions Q45): cached data is persisted to the device, the connection state comes
// from NetInfo, and a log saved offline is a paused mutation that resumes on reconnect or after a restart.
export const DAY = 24 * 60 * 60 * 1000;
// A rule the database enforces (lower reading, plan limit, constraint, bad input): sending it again won't help. Anything else (no answer) is retried.
const ruleError = (e: unknown) => /^(P0|22|23|42|54|PGRST)/.test((e as { code?: string })?.code ?? '');
// A rule or bad-input error (a link with a bad id: 22P02, no row: PGRST116) won't change on a retry: fail at once, not after ~30 s (BUG-057).
export const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 7 * DAY, retry: (n, e) => n < 3 && !ruleError(e) } } });

/** Saves a form is awaiting online: the form shows its own error and forgets them (forgetSave). */
export const watchedSaves = new WeakSet<object>();
export function forgetSave(vars: object) {
  const cache = queryClient.getMutationCache();
  const m = cache.find({ predicate: (x) => x.state.variables === vars });
  if (m) cache.remove(m);
}

// A queued save that still fails when it is finally sent is kept (and persisted) with its error, so Timeline can offer Try again /
// Discard; before BUG-010 it was dropped with no word to the user. Without an end time (Infinity) a failed save is never forgotten.
const keepFailed = {
  gcTime: Infinity,
  retry: (n: number, e: unknown) => n < 3 && !ruleError(e),
  onError: (e: unknown, vars: unknown) => {
    if (watchedSaves.has(vars as object)) return; // the form that waits for it shows its own error
    toastError(i18n.t('tl.sendFailed'));
    upgradeOnLimitError(e, 'max_logs'); // L-04
  },
};
export const SAVE_KEYS = new Set<string>([SAVE_LOG_KEY[0], SAVE_VISIT_KEY[0]]);
// Nothing enqueues saveLog any more: this default only sends logs queued offline by the previous version (the database copies them to visits).
queryClient.setMutationDefaults(SAVE_LOG_KEY, {
  ...keepFailed,
  mutationFn: saveLog,
  onSuccess: () => {
    for (const key of ['vehicles', 'logs', 'expenses', 'visits', 'parts']) queryClient.invalidateQueries({ queryKey: [key] });
  },
});
queryClient.setMutationDefaults(SAVE_VISIT_KEY, {
  ...keepFailed,
  mutationFn: saveVisit,
  onSuccess: () => {
    for (const key of ['vehicles', 'logs', 'expenses', 'visits', 'tracked', 'parts']) queryClient.invalidateQueries({ queryKey: [key] });
  },
});
// Bump the key's version whenever a query's data shape changes, so an old cached shape is never read back.
export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'queryCache.v4' });
// Not worth keeping on the phone: the big brand list (Android rejects a storage row over ~2 MB), signed links that expire
// within the hour, and a shared record someone else owns.
const SKIP = new Set(['car_catalog', 'avatar', 'log-receipt', 'share']);
export const dehydrateOptions = {
  shouldDehydrateQuery: (q: { queryKey: readonly unknown[]; state: { status: string } }) => q.state.status === 'success' && !SKIP.has(String(q.queryKey[0])),
  // Waiting saves, and saves that failed when sent (Timeline offers Try again), survive a restart.
  shouldDehydrateMutation: (m: { options: { mutationKey?: readonly unknown[] }; state: { isPaused: boolean; status: string } }) =>
    m.state.isPaused || (m.state.status === 'error' && SAVE_KEYS.has(String(m.options.mutationKey?.[0]))),
};
// Cached data belongs to one user: drop it whenever the signed-in user changes (sign out, an expired session,
// another account), so the next person on this phone never sees it. The first event only restores the session.
/** Recordings belong to the account that made them: like waiting saves, they go only when another account signs in (L-05). */
async function dropQueuedVoice() {
  const [{ useVoiceQueue }, { dropVoice }] = await Promise.all([import('@/stores/voiceQueue'), import('./voiceSend')]);
  useVoiceQueue.getState().items.forEach((i) => dropVoice(i.id));
}
/** The notifications list, the "already notified" memory and per-user choices belong to one account. */
async function wipeLocalUserData() {
  try {
    const [{ useInbox }, { useSettings }] = await Promise.all([import('@/stores/notifyInbox'), import('@/stores/settingsStore')]);
    useInbox.getState().clear();
    await AsyncStorage.removeItem('notifySent');
    useSettings.getState().setCurrentVehicle(null);
    useSettings.getState().set({ expensesAll: false });
  } catch {} // best effort: a failure here must never break sign-in
}
// Waiting saves are kept through a sign-out or an expired session (NEW-06): they belong to the last account,
// so they are dropped only when a different account signs in. That owner is remembered across restarts.
let cacheOwner: string | null | undefined;
supabase.auth.onAuthStateChange((e, s) => {
  const id = s?.user.id ?? null;
  // BUG-067: started offline with an expired token, auth reports "no session" first and the user once back online. That is not
  // a sign-out: it must not wipe the inbox, the cache and queued voice notes, so it leaves the owner unknown.
  if (e === 'INITIAL_SESSION' && !id) return;
  const first = cacheOwner === undefined;
  if (!first && cacheOwner !== id) {
    queryClient.getQueryCache().clear();
    wipeLocalUserData(); // the same goes for what the app keeps outside the cache
  }
  cacheOwner = id;
  if (id) AsyncStorage.getItem('queueOwner').then((owner) => {
    if (owner && owner !== id) {
      queryClient.getMutationCache().clear();
      dropQueuedVoice().catch(() => {});
    }
    // First event is another account (the last one's session expired for good, no sign-out ran): drop the last one's data too.
    if (owner && owner !== id && first) {
      queryClient.getQueryCache().clear();
      wipeLocalUserData();
    }
    if (owner !== id) AsyncStorage.setItem('queueOwner', id);
  }).catch(() => {});
});
onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false)));
// Reminders follow the data: reschedule after any successful write and whenever the app comes back.
queryClient.getMutationCache().subscribe((e) => {
  if (e.type === 'updated' && e.action.type === 'success') syncNotifications();
});
AppState.addEventListener('change', (s) => s === 'active' && syncNotifications());

