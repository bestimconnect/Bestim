import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Car, Check, Lock } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { toastError } from '@/components/Toast';
import { Button, Item, Text } from '@/components/ui';
import { showUpgrade, useEntitlements } from '@/lib/entitlements';
import { errorText } from '@/lib/errors';
import { useLockedVehicles, useVehicles, vehicleName, type Vehicle } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/lib/theme';
import { useSettings } from '@/stores/settingsStore';

type LockState = { max_cars: number | null; need_choice: boolean };

/**
 * Q184: a plan ended while the owner has more cars than the new plan allows. Until they pick the cars they keep, this
 * covers the app on every open; the others are locked (read-only, data kept) and open again when the plan allows them.
 * The server decides (vehicle_lock_state); offline or on an error nothing is shown.
 */
export function CarLockGate() {
  const { t } = useTranslation();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const session = useSession();
  const userId = session?.user.is_anonymous ? undefined : session?.user.id;
  const ent = useEntitlements().data;
  const { data } = useQuery({
    queryKey: ['vehicle_lock', userId, ent?.plan_id, ent?.expires_at],
    enabled: !!userId,
    gcTime: 0, // never from the saved cache: always the server's answer for this launch
    queryFn: async () => {
      const { data, error } = await supabase.rpc('vehicle_lock_state');
      if (error) throw error;
      return data as LockState;
    },
  });
  const open = useVehicles().data ?? [];
  const locked = useLockedVehicles().data ?? [];
  const [keep, setKeep] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  if (!data?.need_choice || data.max_cars == null) return null;
  const max = data.max_cars;
  const cars = [...open, ...locked];
  const toggle = (id: string) => {
    Haptics.selectionAsync();
    setKeep((k) => (k.includes(id) ? k.filter((x) => x !== id) : max === 1 ? [id] : k.length < max ? [...k, id] : k));
  };
  const save = async () => {
    setSaving(true);
    const { error } = await supabase.rpc('keep_vehicles', { p_keep: keep });
    setSaving(false);
    if (error) return toastError(errorText(error));
    useSettings.getState().setCurrentVehicle(keep[0]);
    await qc.invalidateQueries();
  };

  return (
    <View style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]} className="gap-4 bg-paper px-6" accessibilityViewIsModal>
      <View className="h-14 w-14 items-center justify-center rounded-full bg-white">
        <Lock size={26} color={c.ink} />
      </View>
      <Text variant="heading">{t('carLock.title', { count: max })}</Text>
      <Text variant="body" className="text-muted">{t('carLock.body', { count: max })}</Text>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerClassName="gap-2.5 py-2">
        {cars.map((v) => {
          const on = keep.includes(v.id);
          return (
            <Item
              key={v.id}
              icon={Car}
              title={vehicleName(v)}
              chevron={false}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => toggle(v.id)}
              aside={on ? (
                <View className="h-6 w-6 items-center justify-center rounded-full bg-ink">
                  <Check size={14} color={c.paper} strokeWidth={3} />
                </View>
              ) : null}
            />
          );
        })}
      </ScrollView>
      <Button title={t('carLock.keep', { count: max })} onPress={save} loading={saving} disabled={keep.length === 0} />
      <Button title={t('carLock.plans')} variant="ghost" onPress={() => router.push('/plans')} />
    </View>
  );
}

/** Locked cars at the end of the car lists: shown with a lock; tapping one explains how to open it again. */
export function LockedCarRows({ onPress }: { onPress?: () => void }) {
  const { t } = useTranslation();
  const ent = useEntitlements().data;
  const locked = useLockedVehicles().data ?? [];
  return locked.map((v: Vehicle) => (
    <Item
      key={v.id}
      icon={Lock}
      title={vehicleName(v)}
      subtitle={t('carLock.lockedSub')}
      chevron={false}
      tone="blush"
      onPress={() => {
        onPress?.();
        showUpgrade('limit', ent, ent?.entitlements?.max_cars ?? null, 'max_cars');
      }}
    />
  ));
}
