import { router } from 'expo-router';
import { showUpgrade, useLock } from '@/lib/entitlements';
import { Download, TriangleAlert, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Segment } from '@/components/money/Segment';
import { useSession } from '@/lib/session';

import { PageHeader } from '@/components/PageHeader';
import { signOut } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { shadows, useColors } from '@/lib/theme';
import { Field, Note, PressableScale, Text } from '@/components/ui';

// Delete account (Q34), v2 flow 10 #5 + flow 13: the user types the word to confirm; 30-day recovery.
// The screen 46 layout. The root gate lands on Welcome after signOut().
export default function DeleteAccount() {
  const { t } = useTranslation();
  const exp = useLock('export');
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [typed, setTyped] = useState('');
  const match = typed.trim().toLowerCase() === t('feedback.deleteAccount.word').toLowerCase();

  // Soft delete: the account is kept 30 days; signing in again offers "restore" (restore-account).
  // ponytail: Apple's token is revoked only when the account is deleted for good (purgeAccount), so the 30-day purge job must call it too.
  // L-07: each car others drive stays with them unless the owner says to delete it too.
  const me = useSession()?.user.id;
  const family = useQuery({
    queryKey: ['family-cars'],
    queryFn: async () => {
      const { data, error } = await supabase.from('vehicle_members').select('vehicle_id, vehicles!inner(user_id, make, model, nickname, deleted_at)');
      if (error) throw error;
      const mine = data.filter((m) => m.vehicles.user_id === me && !m.vehicles.deleted_at);
      return [...new Map(mine.map((m) => [m.vehicle_id, m.vehicles.nickname?.trim() || `${m.vehicles.make} ${m.vehicles.model}`]))];
    },
  });
  const [drop, setDrop] = useState<Record<string, boolean>>({});
  const remove = async () => {
    for (const [id] of family.data ?? []) {
      if (!drop[id]) continue;
      const { error } = await supabase.rpc('soft_delete_vehicle', { p_vehicle_id: id });
      if (error) throw error;
    }
    const { error } = await supabase.rpc('soft_delete_my_account');
    if (error) throw error;
    // #166: land on Sign in with a lasting note (a toast was lost in the jump to the intro). Sign in is a signed-out screen,
    // so the root gate leaves it there once the sign-out lands.
    // R3-030: sign out FIRST (as the password reset does), then open Sign in: the other way round the gate saw a signed-in account on /login and sent it Home, then to the intro.
    await signOut();
    router.replace({ pathname: '/login', params: { notice: 'accountDeleted' } });
  };

  const run = async () => {
    if (!match || !family.data) return;
    setBusy(true);
    setFailed(false);
    try {
      await remove();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader title={t('feedback.deleteAccount.header')} />
      {/* Keeps the bottom button above the keyboard; Android is edge-to-edge, so the window no longer shrinks for it (BUG-016). */}
      <KeyboardAvoidingView className="flex-1" behavior="padding">
      <ScrollView className="flex-1" contentContainerClassName="gap-3.5 px-6 pb-4 pt-3" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        <View className="items-center">
          <View className="h-[92px] w-[92px] items-center justify-center rounded-full bg-blush">
            <TriangleAlert size={46} color={c.danger} strokeWidth={1.6} />
          </View>
        </View>
        <Text variant="body" className="px-1.5 text-center text-muted" style={{ fontSize: 14.5, lineHeight: 23 }}>{t('feedback.deleteAccount.body')}</Text>
        <View className="gap-[9px] rounded-[24px] bg-white p-4" style={{ boxShadow: shadows.ring }}>
          {(['l1', 'l2', 'l3'] as const).map((k) => (
            <View key={k} className="flex-row items-center gap-2">
              <View className="h-[18px] w-[18px] items-center justify-center rounded-full bg-danger"><X size={10} color="#FFFFFF" strokeWidth={3} /></View>
              <Text variant="body" className="flex-1" style={{ fontSize: 13.5 }}>{t(`feedback.deleteAccount.${k}`)}</Text>
            </View>
          ))}
        </View>
        {family.data?.map(([id, name]) => (
          <View key={id} className="gap-2 rounded-[24px] bg-white p-4" style={{ boxShadow: shadows.ring }}>
            <Text variant="label" style={{ fontSize: 14 }}>{t('feedback.deleteAccount.familyTitle', { car: name })}</Text>
            <Segment<'keep' | 'drop'> value={drop[id] ? 'drop' : 'keep'} onChange={(v) => setDrop((d) => ({ ...d, [id]: v === 'drop' }))} options={[{ value: 'keep', label: t('feedback.deleteAccount.familyKeep') }, { value: 'drop', label: t('feedback.deleteAccount.familyDrop') }]} />
            <Text variant="caption" className="text-muted">{t(drop[id] ? 'feedback.deleteAccount.familyDropHint' : 'feedback.deleteAccount.familyKeepHint')}</Text>
          </View>
        ))}
        <PressableScale accessibilityRole="button" onPress={() => (exp.locked ? showUpgrade('feature', exp.ent, null, 'export') : router.push('/account/export'))} className="flex-row items-center gap-[13px] rounded-[22px] bg-white px-3.5 py-[13px]" style={{ boxShadow: shadows.ring }}>
          <View className="h-11 w-11 items-center justify-center rounded-full bg-paper"><Download size={20} color={c.muted} strokeWidth={1.7} /></View>
          <Text variant="label" style={{ fontSize: 14 }}>{t('feedback.delete.export')}</Text>
        </PressableScale>
        <Field label={t('feedback.deleteAccount.confirmLabel')} value={typed} onChangeText={setTyped} autoCapitalize="none" autoCorrect={false} />
        {failed ? <Note tone="warning" text={t('feedback.deleteAccount.error')} /> : null}
      </ScrollView>
      <View className="gap-2.5 px-6 pb-3 pt-2">
        {/* Off until the word is typed, and says so (SC-43). */}
        <PressableScale accessibilityRole="button" accessibilityState={{ disabled: !match || busy }} disabled={busy || !match} onPress={run} className={`h-[54px] items-center justify-center rounded-full bg-danger ${match ? '' : 'opacity-40'}`}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text variant="label" className="text-[#FFFFFF]" numberOfLines={1}>{t(match ? 'feedback.deleteAccount.confirm' : 'feedback.deleteAccount.confirmLabel')}</Text>}
        </PressableScale>
        <PressableScale accessibilityRole="button" onPress={router.back} className="min-h-[48px] items-center justify-center">
          <Text variant="caption" className="text-ink" style={{ fontSize: 13.5 }}>{t('feedback.deleteAccount.keep')}</Text>
        </PressableScale>
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
