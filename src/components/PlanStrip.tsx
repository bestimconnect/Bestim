import { router, useIsFocused } from 'expo-router';
import { useEffect } from 'react';

import { usePlans } from '@/lib/entitlements';
import { useSession } from '@/lib/session';
import { useSettings } from '@/stores/settingsStore';

/** The plans tour (/welcome), once per account on this phone, after the owner's first record (Q125): value first, prices second.
 * Only while Home is on screen, so it follows the success screen instead of covering it (Q174). */
export function usePlanTour(started: boolean) {
  const userId = useSession()?.user.id;
  const seen = useSettings((s) => s.planTourSeen);
  const ready = !!usePlans().data?.length;
  const focused = useIsFocused();
  useEffect(() => {
    const list = seen?.split(' ') ?? [];
    if (!userId || !ready || !started || !focused || list.includes(userId)) return;
    useSettings.getState().set({ planTourSeen: [...list, userId].join(' ') });
    router.push('/welcome');
  }, [userId, ready, started, focused, seen]);
}
