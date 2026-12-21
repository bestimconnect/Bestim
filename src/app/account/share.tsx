import { useRefresh } from '@/components/Refresh';
import { onlineManager } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Car, Check } from 'lucide-react-native';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { useEffect, useState } from 'react';
import { I18nManager, Keyboard, KeyboardAvoidingView, ScrollView, Share, View } from 'react-native';

import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { ErrorState } from '@/components/ErrorState';
import { toast, toastError } from '@/components/Toast';
import { openCapture } from '@/lib/reading';
import { PageHeader } from '@/components/PageHeader';
import { Button, Card, Chip, Choice, Field, FooterBar, Item, Note, Section, Text } from '@/components/ui';
import { blockFeature, useEntitlements } from '@/lib/entitlements';
import { SITE } from '@/lib/links';
import { sheet, useAskBeforeLeaving } from '@/lib/sheet';
import { useCurrentVehicle, useCarParts, useVehicles, vehicleName } from '@/lib/queries';
import { useAllVisits } from '@/lib/services';
import { supabase } from '@/lib/supabase';

// Screen 41 — Share vehicle history (decisions Q43); ar-light 41/مشاركة تاريخ سيارة.png
type Mode = 'qr' | 'link';

/** A raw token or a pasted `bestim://receive?token=…` link -> the token. */
const tokenOf = (s: string) => s.trim().match(/token=([^&\s#]+)/)?.[1] ?? s.trim();

export default function ShareScreen() {
  const { t, i18n } = useTranslation();
  const dateLocale = () => (i18n.language === 'ar' ? ar : enUS);
  const refresh = useRefresh();
  const vehicles = useVehicles();
  const { vehicle: current } = useCurrentVehicle();
  const { id: startId } = useLocalSearchParams<{ id?: string }>();
  const [pickedId, setPickedId] = useState<string | null>(startId ?? null);
  const [days, setDays] = useState<7 | 30 | 0>(7); // 0 = no expiry
  const vehicle = vehicles.data?.find((v) => v.id === pickedId) ?? current;
  const logs = useAllVisits(vehicle?.id); // what the buyer receives (get_share counts the same)
  const { parts } = useCarParts(vehicle);
  const [mode, setMode] = useState<Mode>('qr');
  const [link, setLink] = useState<string | null>(null);
  const [ends, setEnds] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [pasted, setPasted] = useState('');
  const [receiving, setReceiving] = useState(false); // the paste field has focus
  const ent = useEntitlements().data;
  useAskBeforeLeaving(!!pasted.trim()); // R4-B-07: Back with the keyboard open must not silently drop a pasted link
  // R3-011: Android Back closes the keyboard but the field keeps focus: the keyboard closing ends "receiving" too.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => setReceiving(false));
    return () => sub.remove();
  }, []);

  const name = vehicle ? vehicleName(vehicle) : '';
  const count = logs.data?.length ?? 0;
  const empty = logs.isSuccess && count === 0;

  const prepare = async () => {
    if (!vehicle || blockFeature(ent, 'share_history')) return;
    if (!onlineManager.isOnline()) return toastError(t('errors.network')); // fail fast instead of a long spinner (UX #150)
    setBusy(true);
    setError(false);
    // R3-010: every link is new, with its own end date, and older open links of this car are stopped first (no more silent 30-day or no-expiry link behind "7 days").
    const end = new Date(Date.now() + (days || 3650) * 864e5).toISOString(); // ponytail: "no expiry" = 10 years
    await supabase.from('vehicle_shares').update({ status: 'expired' }).eq('vehicle_id', vehicle.id).eq('status', 'pending');
    const ins = await supabase.from('vehicle_shares').insert({ vehicle_id: vehicle.id, expires_at: end }).select('share_token').single();
    const token = ins.data?.share_token;
    if (!token && ins.error?.code === '42501') blockFeature({ plan_id: '-', entitlements: {} }, 'share_history'); // RLS: plan has no sharing
    if (token) setEnds(days ? end : null);
    setBusy(false);
    if (token) setLink(`${SITE}/receive?token=${token}`);
    else setError(true);
  };
  const stop = async () => {
    if (!vehicle) return;
    await supabase.from('vehicle_shares').update({ status: 'expired' }).eq('vehicle_id', vehicle.id).eq('status', 'pending');
    setLink(null);
    setEnds(null);
    toast(t('share.stopped'));
  };
  const confirmStop = () =>
    sheet(t('share.stopTitle'), t('share.stopBody'), [
      { text: t('account.cancel'), style: 'cancel' },
      { text: t('share.stop'), style: 'destructive', onPress: stop },
    ]);
  const send = () => link && Share.share({ message: t('share.message', { vehicle: name, link }) });

  if (logs.isError && !logs.data) return <ErrorState onRetry={logs.refetch} retrying={logs.isRefetching} />;
  const sees = [t('share.see1'), t('share.see2'), t('share.see3')];
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
      <PageHeader title={t('share.buyerTitle')} sub={t('account.shareSub')} />
      {/* Keeps the bottom button above the keyboard; Android is edge-to-edge, so the window no longer shrinks for it (BUG-025). */}
      <KeyboardAvoidingView className="flex-1" behavior="padding">
      <ScrollView refreshControl={refresh} className="flex-1" contentContainerClassName="gap-5 px-6 pb-6 pt-2" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Choice<Mode> className="bg-line" value={mode} onChange={setMode} options={[{ value: 'qr', label: t('share.qr') }, { value: 'link', label: t('share.linkTab') }]} />
        <View className="gap-3">
          {vehicle ? (
            <Item icon={Car} title={name} subtitle={t('share.sub', { n: count, m: parts.length })} chevron={false} />
          ) : null}
          {/* With 2+ cars the chips only pick (no edit or delete here, Q176). */}
          {(vehicles.data?.length ?? 0) > 1 ? (
            <View className="flex-row flex-wrap gap-[7px]">
              {vehicles.data!.map((v) => <Chip key={v.id} label={vehicleName(v)} selected={v.id === vehicle?.id} onPress={() => { setPickedId(v.id); setLink(null); }} />)}
            </View>
          ) : null}
          {link && mode === 'qr' ? (
            <Card className="items-center gap-3 p-5">
              <View className="rounded-field bg-[#FFFFFF] p-3">
                <QRCode value={link} size={200} />
              </View>
              <Text variant="caption" className="text-muted">{t('share.noApp')}</Text>
            </Card>
          ) : null}
          {link && mode === 'link' ? (
            <Card className="gap-2 p-4">
              <Text variant="caption" selectable>{link}</Text>
              <Text variant="caption" className="text-muted">{t('share.noApp')}</Text>
            </Card>
          ) : null}
          {link ? (
            <View className="items-center gap-1">
              <Text variant="caption" className="text-muted">{ends ? t('share.ends', { date: format(parseISO(ends), 'd MMM yyyy', { locale: dateLocale() }) }) : t('share.endsNever')}</Text>
              <Button title={t('share.stop')} variant="secondary" onPress={confirmStop} />
            </View>
          ) : null}
          <Card className="gap-2.5 p-4">
            <Text variant="caption" className="text-muted">{t('share.sees')}</Text>
            {sees.map((x) => (
              <View key={x} className="flex-row items-center gap-2.5">
                <View className="h-5 w-5 items-center justify-center rounded-full bg-ok"><Check size={12} color="#FFFFFF" strokeWidth={3} /></View>
                <Text variant="caption" className="flex-1">{x}</Text>
              </View>
            ))}
          </Card>
          <Choice<'7' | '30' | '0'> className="bg-line" value={String(days) as '7' | '30' | '0'} onChange={(v) => { setDays(Number(v) as 7 | 30 | 0); setLink(null); }} options={[{ value: '7', label: t('share.exp7') }, { value: '30', label: t('share.exp30') }, { value: '0', label: t('share.expNone') }]} />
          <Note tone="info" text={t('share.note')} />
          {vehicle?.removed_records ? <Text variant="caption" className="px-1 text-muted">{t('share.removed', { n: vehicle.removed_records })}</Text> : null}
          {empty ? <Text variant="caption" className="px-1 text-muted">{t('share.empty')}</Text> : null}
          {error ? <Note tone="warning" text={t('share.error')} /> : null}
        </View>
        <View>
          <Section title={t('share.received')} />
          <View className="gap-3">
            <Field label={t('share.paste')} value={pasted} onChangeText={setPasted} onFocus={() => setReceiving(true)} onBlur={() => setReceiving(false)} autoCapitalize="none" autoCorrect={false} style={{ textAlign: I18nManager.isRTL ? 'right' : 'left' }} />
            <Button title={t('share.continue')} variant="secondary" disabled={!pasted.trim()} onPress={() => router.push({ pathname: '/receive', params: { token: tokenOf(pasted) } })} />
          </View>
        </View>
      </ScrollView>
      {/* BUG-030: while a received link is typed, "متابعة" is the action: the pinned prepare button steps aside. */}
      {receiving || pasted.trim() ? null : <FooterBar>
        {empty ? (
          <Button title={t('history.emptyCta')} onPress={() => openCapture({ vehicleId: vehicle?.id })} />
        ) : (
          <Button title={link ? t('share.send') : t('share.prepare')} loading={busy} disabled={!vehicle || !logs.isSuccess} onPress={link ? send : prepare} />
        )}
      </FooterBar>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
