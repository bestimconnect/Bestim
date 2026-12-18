import AsyncStorage from '@react-native-async-storage/async-storage';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Linking, Platform } from 'react-native';

import i18n from './i18n';
import { buildParts, type Unit } from './parts';
import { CATALOG_JOIN, fetchTrackedRows, vehicleName } from './queries';
import { DEFAULT_PREFS, planNotifications, type PlanPart, type PlanVehicle, type Prefs } from './reminderPlan.ts';
import { registerPushToken } from './pushToken';
import { supabase } from './supabase';
import { useInbox, type InboxItem } from '@/stores/notifyInbox';

// On-device reminders (decisions Q37–Q39). What to schedule is decided by the pure planner in
// reminderPlan.ts; this file loads the data, asks the OS, and schedules. Server push comes in Phase 6.

const SENT_KEY = 'notifySent';
const MAX_PENDING = 60; // iOS keeps 64 pending notifications

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** A notification the OS showed while the app was open: move it into the list now instead of at the next sync. */
Notifications.addNotificationReceivedListener(() => {
  useInbox.getState().deliver();
  fetchAnnouncements();
});

/** Admin messages (Q147) are saved in the database, so they reach the bell even when the phone alert was off or missed. Newest 20, language picked here. */
export async function fetchAnnouncements() {
  try {
    const joined = (await supabase.auth.getSession()).data.session?.user.created_at ?? '';
    const { data } = await supabase.from('announcements').select('id, title_ar, title_en, body_ar, body_en, action, action_value, created_at').order('created_at', { ascending: false }).limit(20);
    const en = i18n.language === 'en';
    useInbox.getState().add(
      (data ?? []).map((a) => ({
        id: `ann-${a.id}`,
        kind: 'announcement' as const,
        title: en && a.title_en ? a.title_en : a.title_ar,
        body: en && a.body_en ? a.body_en : a.body_ar,
        url: a.action !== 'none' && a.action_value ? a.action_value : '/notifications', // info only: the row just opens the list
        at: a.created_at,
        read: a.created_at < joined, // UX #23: messages from before the account existed are not "new" (no bell dot on a fresh account)
      })),
    );
  } catch {}
}

/** The user tapped a notification: make sure it is in the list, mark it read, return its screen (Q92). Null when it carries none. */
export async function openedFromNotification(response: Notifications.NotificationResponse) {
  const inbox = useInbox;
  if (!inbox.persist.hasHydrated()) await inbox.persist.rehydrate();
  inbox.getState().deliver();
  const { identifier, content } = response.notification.request;
  inbox.getState().items.filter((i) => i.id.startsWith(`${identifier}@`)).forEach((i) => inbox.getState().markRead(i.id));
  const url = content.data?.url;
  return typeof url === 'string' ? url : null;
}

/** Where a tapped notification or bell row goes: an https link opens the browser, a path opens that screen. */
export function openTarget(url: string, push: (path: string) => void) {
  if (/^https:\/\//.test(url)) Linking.openURL(url).catch(() => {});
  else push(url);
}

export async function notificationsAllowed() {
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Q39: show screen 45 once, after a saved log, to signed-in users the OS hasn't asked yet. */
export async function shouldAskNotifications() {
  const { useSettings } = await import('@/stores/settingsStore');
  const { data } = await supabase.auth.getSession();
  if (useSettings.getState().notifyAsked || !data.session) return false;
  // R3-027: Android 13+ reports "denied" (not "undetermined") until the first question, but still can ask: canAskAgain tells the two apart.
  const p = await Notifications.getPermissionsAsync();
  return p.status === 'undetermined' || (p.status === 'denied' && p.canAskAgain);
}

/** Q151: every service-record save ends here (the form, Mark done, voice; not costs, not the widget). Asks once, else the caller's exit. */
export async function afterRecordSaved(params: Record<string, string> = {}, exit?: () => void) {
  if (await shouldAskNotifications().catch(() => false)) router.push({ pathname: '/notify-permission', params });
  else exit?.();
}

/** Android files every reminder under this category in the phone's settings (re-set each sync so the name follows the language). Android 13+ only shows the permission prompt once a channel exists. */
async function ensureChannel() {
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('default', { name: i18n.t('notify.channel'), importance: Notifications.AndroidImportance.DEFAULT });
}

/** Ask the OS (screen 45 / the banner on 28). Returns whether notifications are allowed now. */
export async function requestNotifications() {
  await ensureChannel();
  const granted = (await Notifications.requestPermissionsAsync()).granted;
  if (granted) await syncNotifications();
  return granted;
}

/** Cancel everything and reschedule from the current data. Safe to call often; never throws. */
export async function syncNotifications() {
  try {
    const { data: auth } = await supabase.auth.getSession();
    const user = auth.session?.user;
    // Notifications page (Q92): what was scheduled and is now past has been shown, so it joins the list.
    if (!user) {
      await Notifications.cancelAllScheduledNotificationsAsync(); // signed out: the reminders and the list belong to that account
      return useInbox.getState().clear();
    }
    useInbox.getState().deliver();
    await fetchAnnouncements();
    // Not wiped here: if anything below fails or returns early (offline, no permission) the pending alerts stay and are still
    // delivered when their time passes. Only the final setScheduled() replaces them. (Wiping early was why alerts vanished.)
    await ensureChannel();
    if (!(await notificationsAllowed())) return;
    registerPushToken();

    const [profile, vehicles] = await Promise.all([
      supabase.from('profiles').select('notification_prefs').eq('id', user.id).single(),
      supabase.from('vehicles').select(`*, ${CATALOG_JOIN}`).is('locked_at', null), // Q184: no reminders for a locked car
    ]);
    if (profile.error || vehicles.error) return;
    const tracked = await Promise.all(vehicles.data.map((v) => fetchTrackedRows(v.id))); // the same parts as Home (BUG-027: visits, not logs)

    const prefs = { ...DEFAULT_PREFS, ...(profile.data.notification_prefs as Partial<Prefs> | null) };
    const arabic = i18n.language === 'ar';

    const parts: PlanPart[] = [];
    const planVehicles: PlanVehicle[] = [];
    vehicles.data.forEach((v, i) => {
      for (const part of buildParts(v, tracked[i]))
        parts.push({
          vehicleId: v.id,
          trackedItemId: part.id,
          name: arabic ? part.name_ar : part.name_en,
          vehicleName: vehicleName(v),
          unit: v.odometer_unit as Unit,
          status: part.status,
          snoozedUntil: part.snoozedUntil, // tracked_items.snoozed_until
        });
      // Q23: only nudge for the odometer when the vehicle has parts that depend on it.
      if (v.odometer_updated_at && parts.some((p) => p.vehicleId === v.id)) planVehicles.push({ id: v.id, name: vehicleName(v), odometerUpdatedAt: v.odometer_updated_at });
    });

    const sent = JSON.parse((await AsyncStorage.getItem(SENT_KEY)) ?? '{}');
    const plan = planNotifications(parts, planVehicles, prefs, sent);
    await AsyncStorage.setItem(SENT_KEY, JSON.stringify(plan.sent));

    const t = i18n.t.bind(i18n);
    const inbox: Omit<InboxItem, 'read'>[] = [];
    const schedule = async (kind: InboxItem['kind'], id: string, at: Date, content: { title: string; body: string; data: { url: string } }, trigger: Notifications.NotificationTriggerInput) => {
      await Notifications.scheduleNotificationAsync({ identifier: id, content, trigger });
      inbox.push({ id: `${id}@${at.toISOString()}`, kind, title: content.title, body: content.body, url: content.data.url, at: at.toISOString() });
    };
    // Only now, with the new plan ready, the old alerts go (BUG-071: wiping at the top left none after an offline or failed sync).
    await Notifications.cancelAllScheduledNotificationsAsync();
    const dated = plan.planned.filter((p) => p.kind !== 'weekly').sort((a, b) => +a.at - +b.at).slice(0, MAX_PENDING);
    for (const p of dated) {
      const trigger = { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at } as const;
      if (p.kind === 'odometer') {
        const n = differenceInCalendarDays(p.at, parseISO(p.vehicle.odometerUpdatedAt));
        await schedule('odometer', p.key, p.at, { title: t('notify.odometerTitle'), body: t('notify.odometerBody', { vehicle: p.vehicle.name, n }), data: { url: '/update-odometer' } }, trigger);
        continue;
      }
      const { status, name, unit, vehicleId, trackedItemId } = p.part;
      const body =
        p.kind === 'overdue'
          ? t('notify.overdueBody')
          : status.dueDate
            ? t('notify.soonDate', { date: format(parseISO(status.dueDate), 'd MMMM', { locale: arabic ? ar : enUS }) })
            : t('notify.soonKm', { km: Math.max(status.remainingKm ?? 0, 0).toLocaleString('en-US'), unit: t(`home.${unit}`) });
      await schedule(
        p.kind,
        p.key,
        p.at,
        {
          title: t(p.kind === 'overdue' ? 'notify.overdueTitle' : 'notify.soonTitle', { part: name }),
          body,
          data: { url: `/part?vehicleId=${vehicleId}&trackedId=${trackedItemId}` },
        },
        trigger,
      );
    }

    const weekly = plan.planned.find((p) => p.kind === 'weekly');
    if (weekly)
      await schedule(
        'weekly',
        'weekly',
        nextFriday(weekly.hour),
        { title: t('notify.weeklyTitle'), body: t('notify.weeklyBody'), data: { url: '/' } },
        { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: 6, hour: weekly.hour, minute: 0 }, // 6 = Friday
      );
    useInbox.getState().setScheduled(inbox);
  } catch (e) {
    // A reminder that fails to schedule must never break the app; the next sync retries.
    if (__DEV__) console.warn('syncNotifications', e);
  }
}

/** The next Friday at `hour` (today if it is Friday and the hour hasn't come yet): when the weekly summary shows. */
function nextFriday(hour: number, now = new Date()) {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((5 - now.getDay() + 7) % 7), hour);
  if (at <= now) at.setDate(at.getDate() + 7);
  return at;
}
