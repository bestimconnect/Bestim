import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';

import type { Database } from '@/types/database';

// R3-012 / R3-018: after the network drops and comes back (or Wi-Fi moves to mobile data), Android keeps reusing a dead pooled connection:
// requests are sent and never answered until the app restarts. For one minute after a network change every request asks for a fresh connection.
let freshUntil = 0;
let lastNet = '';
NetInfo.addEventListener((n) => {
  const now = `${n.isConnected}:${n.type}`;
  if (lastNet && now !== lastNet) freshUntil = Date.now() + 60_000;
  lastNet = now;
});
const fresh = (init?: RequestInit): RequestInit | undefined => {
  if (Date.now() > freshUntil) return init;
  const headers = new Headers(init?.headers);
  headers.set('Connection', 'close');
  return { ...init, headers };
};

export const supabase = createClient<Database>(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
  // pkce: an email link carries a one-time code that only the phone that asked for it can turn into a session.
  {
    auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, flowType: 'pkce' },
    // A dead connection must fail, not spin forever. Uploads and the AI functions can be slow, so they get longer.
    // A call that brings its own signal (e.g. functions.invoke with `timeout`) keeps it.
    global: {
      fetch: (input, init) => {
        if (init?.signal) return fetch(input, fresh(init));
        const slow = /\/(storage|functions)\/v1\//.test(String(input));
        const stop = new AbortController();
        const timer = setTimeout(() => stop.abort(), slow ? 120_000 : 15_000);
        return fetch(input, { ...fresh(init), signal: stop.signal }).finally(() => clearTimeout(timer));
      },
    },
  },
);

// Only refresh tokens while the app is in the foreground (Supabase RN guidance).
AppState.addEventListener('change', (s) =>
  s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh(),
);
