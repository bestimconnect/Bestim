import { onlineManager } from '@tanstack/react-query';

import i18n from './i18n';

const KEYS: Record<string, string> = {
  invalid_credentials: 'errors.invalidLogin',
  user_already_exists: 'errors.emailTaken',
  email_exists: 'errors.emailTaken',
  email_not_confirmed: 'errors.emailNotConfirmed',
  over_email_send_rate_limit: 'errors.tooMany',
  over_request_rate_limit: 'errors.tooMany',
  weak_password: 'errors.weakPassword',
  same_password: 'errors.samePassword',
  user_banned: 'errors.suspended', // D-118: suspended from the dashboard
};

/** What to show when something fails: our own words in the user's language, never the server's raw English (Q81). Offline it always says so (Q45, C#22). */
export function errorText(e: unknown, fallback = 'errors.generic'): string {
  const { code, message, name } = (e ?? {}) as { code?: string; message?: string; name?: string };
  if (!onlineManager.isOnline()) return i18n.t('errors.network');
  if (name === 'AuthRetryableFetchError' || name === 'AbortError' || /network|failed to fetch|abort/i.test(message ?? '')) return i18n.t('errors.network');
  if (/lower_reading/.test(message ?? '')) return i18n.t('errors.lowerReading'); // the database's own refusals arrive in the message
  if (/needs_reason/.test(message ?? '')) return i18n.t('errors.needsReason');
  if (/vehicle_locked/.test(message ?? '')) return i18n.t('errors.vehicleLocked'); // Q184
  if (/correction_closed/.test(message ?? '')) return i18n.t('errors.correctionClosed'); // L-19
  return i18n.t(KEYS[code ?? ''] ?? fallback);
}
