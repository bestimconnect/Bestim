import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Car } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/PageHeader';
import { toast, toastError } from '@/components/Toast';
import { Button, Card, Field, Item, Text } from '@/components/ui';
import { can, useEntitlements } from '@/lib/entitlements';
import { showUpgrade } from '@/lib/entitlements';
import { useIsOwner } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useCurrentVehicle, useProfile, useVehicle, useVehicles, vehicleName } from '@/lib/queries';
import { sheet } from '@/lib/sheet';
import { useSettings } from '@/stores/settingsStore';

// A family car (round 1.3). With a car (vehicleId): who is on it, invite someone, remove / leave.
// Without: join a car with a code someone sent you. The code is shown once, works once, ends in 48 hours.
export default function Family() {
  const { t } = useTranslation();
  const { vehicleId } = useLocalSearchParams<{ vehicleId?: string }>();
  const { vehicle } = useVehicle(vehicleId);
  const owner = useIsOwner(vehicle);
  // Opened from Account or the welcome screen (no car): an owner gets a way to their current car, not only the join box.
  const current = useCurrentVehicle().vehicle;
  const mine = useIsOwner(current);
  const profile = useProfile().data;
  const cars = useVehicles().data ?? [];
  const ent = useEntitlements().data;
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [fresh, setFresh] = useState('');
  const [busy, setBusy] = useState(false);
  const people = useQuery({
    queryKey: ['vehicle_people', vehicleId],
    enabled: !!vehicleId,
    queryFn: async () => (await supabase.rpc('vehicle_people', { p_vehicle: vehicleId! })).data ?? [],
  });
  const me = useQuery({ queryKey: ['me-id'], queryFn: async () => (await supabase.auth.getSession()).data.session?.user.id });

  const fail = (e: { message: string }) => toastError(t(e.message.includes('family_full') ? 'family.full' : e.message.includes('bad_code') ? 'family.badCode' : e.message.includes('too_many') ? 'family.tooMany' : e.message.includes('not_in_plan') ? 'family.notInPlan' : 'errors.generic'));
  const invite = async () => {
    if (!can(ent, 'family_garage' as never) && ent?.plan_id) return showUpgrade('feature', ent, null, 'family_garage' as never);
    setBusy(true);
    const { data, error } = await supabase.rpc('create_vehicle_invite', { p_vehicle: vehicleId! });
    setBusy(false);
    if (error) return fail(error);
    setFresh(data);
    Share.share({ message: t('family.shareText', { code: data }) }).catch(() => {});
  };
  const join = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('accept_vehicle_invite', { p_code: code });
    setBusy(false);
    // L-08: the joiner needs Pro too (checked before the code is used up); the owner's lapsed plan is not theirs to fix.
    if (error?.message === 'not_in_plan') return showUpgrade('feature', ent, null, 'family_garage' as never);
    if (error) return error.message.includes('owner_not_in_plan') ? toastError(t('family.ownerNotInPlan')) : fail(error);
    await qc.invalidateQueries({ queryKey: ['vehicles'] });
    toast(t('family.joined'));
    // R4-B-04: joining during sign-up finishes the setup: a driver needs no car of their own.
    if (profile && !profile.onboarding_completed) {
      await supabase.from('profiles').update({ onboarding_completed: true }).eq('id', profile.id);
      useSettings.getState().setCurrentVehicle(data);
      await qc.invalidateQueries({ queryKey: ['profile'] });
      router.dismissAll();
      return router.replace('/');
    }
    router.replace({ pathname: '/vehicle/[id]', params: { id: data } });
  };
  const remove = async (user: string, self: boolean) => {
    setBusy(true);
    const { error } = await supabase.rpc('remove_vehicle_member', { p_vehicle: vehicleId!, p_user: user });
    setBusy(false);
    if (error) return fail(error);
    await qc.invalidateQueries({ queryKey: ['vehicles'] });
    if (self) return router.dismissTo('/');
    people.refetch();
  };
  const confirmRemove = (user: string, self: boolean) =>
    sheet(t(self ? 'family.leaveTitle' : 'family.removeTitle'), t(self ? 'family.leaveBody' : 'family.removeBody'), [
      { text: t('account.cancel'), style: 'cancel' },
      { text: t(self ? 'family.leave' : 'family.remove'), style: 'destructive', onPress: () => remove(user, self) },
    ]);
  const shared = cars.filter((x) => me.data && x.user_id !== me.data);

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader title={t('family.title')} />
      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-6 pb-8" keyboardShouldPersistTaps="handled">
        {vehicleId ? (
          <>
            <Text className="text-muted">{t(owner ? 'family.ownerBody' : 'family.driverBody')}</Text>
            <Card className="gap-1 px-4 py-2">
              {(people.data ?? []).map((p) => (
                <View key={p.user_id} className="min-h-[52px] flex-row items-center justify-between gap-3">
                  <Text variant="label">{p.name || t('family.someone')}{p.is_owner ? ` · ${t('family.owner')}` : ''}{p.user_id === me.data ? ` · ${t('family.you')}` : ''}</Text>
                  {!p.is_owner && (owner || p.user_id === me.data) ? <Button title={t(p.user_id === me.data ? 'family.leave' : 'family.remove')} variant="secondary" disabled={busy} onPress={() => confirmRemove(p.user_id, p.user_id === me.data)} /> : null}
                </View>
              ))}
            </Card>
            {owner ? (
              <>
                <Button title={t('family.invite')} loading={busy} onPress={invite} />
                {fresh ? (
                  <Card className="items-center gap-1 p-4">
                    <Text variant="caption" className="text-muted">{t('family.codeHint')}</Text>
                    <Text variant="title" selectable style={{ writingDirection: 'ltr', letterSpacing: 2 }}>{fresh}</Text>
                  </Card>
                ) : null}
              </>
            ) : null}
          </>
        ) : (
          <>
            {shared.map((x) => <Item key={x.id} icon={Car} title={vehicleName(x)} subtitle={t('family.shared')} onPress={() => router.setParams({ vehicleId: x.id })} />)}
            {current && mine ? <Button title={t('family.inviteTo', { car: vehicleName(current) })} onPress={() => router.setParams({ vehicleId: current.id })} /> : null}
            <Text className="text-muted">{t('family.joinBody')}</Text>
            <Field label={t('family.code')} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
            <Button title={t('family.join')} loading={busy} disabled={code.trim().length < 6} onPress={join} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
