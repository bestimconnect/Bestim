import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { reportError } from './monitoring';
import { supabase } from './supabase';

// Admin push (Q147): after the OS allows notifications, the phone's Expo token is stored so the dashboard can reach it.
// Never throws: Expo Go, simulators and builds without push credentials simply have no token (the reason goes to Sentry).
let mine: string | null = null;

export async function registerPushToken(): Promise<boolean> {
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    mine = data;
    const { error } = await supabase.rpc('register_push_token', { p_token: data, p_platform: Platform.OS });
    if (error) throw error;
    return true;
  } catch (e) {
    reportError(e, 'push-register');
    return false;
  }
}

/** Call BEFORE signing out (needs the session): the next user of this phone must not receive this account's messages. */
export async function forgetPushToken() {
  try {
    // SUS-P19: after an app restart `mine` is empty until a sync registers it; ask the OS for this phone's token instead of skipping.
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const token = mine ?? (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    if (token) await supabase.rpc('remove_push_token', { p_token: token });
  } catch {}
}
