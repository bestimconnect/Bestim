import { useMutation, useQueryClient } from '@tanstack/react-query';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import { TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/PageHeader';
import { LoadingState } from '@/components/EmptyState';
import { DeadEnd, ErrorState } from '@/components/ErrorState';
import { Num } from '@/components/timeline/Num';
import { Button, Card, Field, FooterBar, Text } from '@/components/ui';
import { useVehicle, useVisit } from '@/lib/queries';
import { refreshRecords } from '@/lib/removeRecord';
import { useVisits } from '@/lib/services';
import { toastError } from '@/components/Toast';
import { errorText } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/lib/theme';

// Screen 20 — Review a flagged reading (decisions Q9) on a visit (visits.needs_review, design 3.2).
export default function ReviewReadingScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const logQuery = useVisit(id);
  const log = logQuery.data;
  const { vehicle, isPending: vehiclesPending, refetch: refetchVehicles } = useVehicle(log?.vehicle_id);
  const logs = useVisits(log?.vehicle_id).data;

  const confirm = useMutation({
    // "The reading is right": clears the flag and moves the car's reading (confirm_visit_reading).
    mutationFn: async () => {
      const { error } = await supabase.rpc('confirm_visit_reading', { p_visit_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      refreshRecords(qc);
      router.back();
    },
    onError: (e) => toastError(errorText(e)),
  });
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  // R3-021: the right reading for THIS visit.
  const fix = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('fix_visit_reading', { p_visit_id: id, p_km: Number(typed.replace(/\D/g, '')) });
      if (error) throw error;
    },
    onSuccess: () => {
      refreshRecords(qc);
      router.back();
    },
    onError: (e) => toastError(errorText(e)),
  });
  if (!log && !logQuery.isPending) return <DeadEnd />; // a link to a missing visit (BUG-057)
  if (log && !vehicle && !vehiclesPending)
    return <ErrorState onRetry={() => { logQuery.refetch(); refetchVehicles(); }} retrying={logQuery.isRefetching} />;
  if (!log || !vehicle)
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
        <PageHeader title={t('log.review.header')} />
        <LoadingState />
      </SafeAreaView>
    );

  const current = log.odometer ?? 0;
  // Previous = latest other visit with a reading on or before this one, else the vehicle's odometer.
  const prevLog = logs?.find((l) => l.id !== log.id && l.odometer != null && l.visit_date <= log.visit_date);
  const previous = prevLog?.odometer ?? vehicle.current_odometer;
  const prevDate = prevLog?.visit_date ?? vehicle.odometer_updated_at ?? log.visit_date;
  const days = Math.max(differenceInCalendarDays(parseISO(log.visit_date), parseISO(prevDate)), 1);

  const diff = Math.abs(current - previous).toLocaleString('en-US');
  // Design flow 11 #7: the reading on a dark tile, the doubt in an amber-edged card, three ways out.
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader title={t('log.review.header')} />
      <ScrollView className="flex-1" contentContainerClassName="gap-3 px-6 pb-6 pt-4" showsVerticalScrollIndicator={false}>
        <View className="items-center rounded-[24px] bg-panel p-4">
          <View className="w-full items-center rounded-[16px] py-6" style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: c.lime }}>
            <Text style={{ fontFamily: 'Poppins_300Light', fontSize: 52, lineHeight: 60, letterSpacing: 6, color: c.lime, writingDirection: 'ltr', fontVariant: ['tabular-nums'] }}>{String(current).padStart(6, '0')}</Text>
          </View>
        </View>
        <Card className="gap-1.5 p-4">
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderRadius: 24, boxShadow: `0 0 0 1.5px ${c.soon}` }} />
          <Text variant="caption" className="text-muted">{t('log.review.odd.read')}</Text>
          <Num value={current.toLocaleString('en-US')} unit={t('log.review.odd.unit')} size={40} />
          <View className="flex-row items-center gap-1.5">
            <TriangleAlert size={14} color={c.soon} />
            <Text variant="caption" className="shrink text-soon">{t(current < previous ? 'log.review.odd.lower' : 'log.review.odd.jump', { diff, days })}</Text>
          </View>
          <Text variant="caption" className="text-muted">{t('log.review.odd.last', { n: previous.toLocaleString('en-US') })}</Text>
        </Card>
        <Text variant="caption" className="px-1 text-muted">{t('log.review.noteBody')}</Text>
        {typing ? <Field label={t('log.review.odd.typeLabel')} value={typed} onChangeText={(v) => setTyped(v.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" autoFocus style={{ writingDirection: 'ltr' }} /> : null}
      </ScrollView>
      <FooterBar inset={false}>
        {typing ? (
          <Button title={t('log.review.odd.saveTyped')} loading={fix.isPending} disabled={!typed} onPress={() => fix.mutate()} />
        ) : (
          <>
            <Button title={t('log.review.odd.right')} loading={confirm.isPending} onPress={() => confirm.mutate()} />
            <Button variant="secondary" title={t('log.review.odd.mine')} onPress={() => setTyping(true)} />
          </>
        )}
      </FooterBar>
    </SafeAreaView>
  );
}
