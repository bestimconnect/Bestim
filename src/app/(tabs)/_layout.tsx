import { router, Tabs, type Href } from 'expo-router';
import { useEffect } from 'react';

import { Tour } from '@/components/Tour';
import { TabBar } from '@/components/TabBar';
import { useSettings } from '@/stores/settingsStore';

// v2 (Q133): four tabs: Home, Timeline, Money (file: expenses), Garage (the Cars list). Account is a pushed page.
// Tabs slide-and-fade (decisions Q108); Money is built at launch so its first visit shows a finished page.
export default function TabsLayout() {
  // UX #136: after the language restart, reopen the page the switch was made on (the car is kept by the saved settings).
  // Read once at mount (after the saved settings load), not on change: the switch sets it just before the restart.
  useEffect(() => {
    const go = () => {
      const { resume } = useSettings.getState();
      if (!resume) return;
      useSettings.getState().set({ resume: null });
      router.push(resume as Href);
    };
    if (useSettings.persist.hasHydrated()) go();
    else return useSettings.persist.onFinishHydration(go);
  }, []);
  return (
    <>
      <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, animation: 'shift' }}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="timeline" />
        <Tabs.Screen name="expenses" options={{ lazy: false }} />
        <Tabs.Screen name="garage" />
      </Tabs>
      <Tour />
    </>
  );
}
