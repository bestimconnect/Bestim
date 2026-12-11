import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { BackHandler, Modal, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { EmptyState, LoadingState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { PartArt } from '@/components/PartArt';
import { Receipt } from '@/components/receipt/Receipt';
import { toast, toastError } from '@/components/Toast';
import { Label } from '@/components/timeline/Row';
import { Trust, trustOf } from '@/components/timeline/Trust';
import { useVisitCorrections } from '@/components/timeline/visitCorrections';
import { Button, Card, Text } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { sheet } from '@/lib/sheet';
import { systemArt } from '@/lib/partArt';
import { useCarParts, useVehicle, useVisit, vehicleName } from '@/lib/queries';
import { refreshRecords } from '@/lib/removeRecord';
import { bilingual, useJobTypes, useSpecialists, visitTotals } from '@/lib/services';
import { supabase } from '@/lib/supabase';
import { CloudOff, Wrench } from 'lucide-react-native';

// Record details as a receipt (Phase 6B "Opening an old record" d2): workshop, date, odometer, one line per job, total, the
// invoice photo inside the paper, notes as the footer; below it the trust label, amendments (the original is always kept),
// fix and delete (soft, 30 days, with Undo). ?stamp=1 (right after a manual save): the receipt prints, the "تم" stamp lands,
// then what changed for the car and تمام, which goes home (never back into the form).
const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });

export default function VisitScreen() {
  const { t, i18n } = useTranslation();
  const arabic = i18n.language === 'ar';
  const locale = arabic ? ar : enUS;
  const p = useLocalSearchParams<{ id: string; stamp?: string }>();
  const id = p.id;
  const stamp = p.stamp === '1';
  const [big, setBig] = useState<string | null>(null); // the invoice photo, full screen
  const qc = useQueryClient();
  const visit = useVisit(id);
  const v = visit.data;
  const { vehicle } = useVehicle(v?.vehicle_id);
  const parts = useCarParts(vehicle).parts;
  const jobTypes = useJobTypes().data ?? [];
  const specialists = useSpecialists().data ?? [];
  const unit = t(`vehicles.unit.${(vehicle?.odometer_unit ?? 'km') as 'km'}`);
  const corrections = useVisitCorrections(id, unit).rows;
  const receipt = useQuery({
    queryKey: ['visits', 'receipt', id, v?.photos],
    enabled: !!v?.photos.length,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('receipts').createSignedUrls(v!.photos, 3600);
      if (error) throw error;
      return data.flatMap((r) => (r.signedUrl ? [r.signedUrl] : []));
    },
  });
  const done = () => {
    router.dismissAll();
    router.dismissTo('/');
  };
  useEffect(() => {
    if (!stamp) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (done(), true));
    return () => sub.remove();
  }, [stamp]);
  const refresh = () => {
    refreshRecords(qc);
    qc.invalidateQueries({ queryKey: ['deleted-items'] });
  };

  const remove = async () => {
    const { error } = await supabase.rpc('soft_delete_visit', { p_visit_id: id });
    if (error) return toastError(errorText(error, 'services.failed'));
    refresh();
    router.back();
    toast(t('services.deleted'), {
      label: t('services.undo'),
      onPress: async () => {
        await supabase.rpc('restore_visit', { p_visit_id: id });
        refresh();
      },
    });
  };
  const confirm = () =>
    sheet(t('services.deleteVisit'), t('services.deleteBody'), [
      { text: t('account.cancel'), style: 'cancel' },
      { text: t('services.deleteVisit'), style: 'destructive', onPress: remove },
    ]);

  // Not in any cached list and offline: the fetch waits, so say so under a header instead of an endless spinner (BUG-035).
  if (visit.isPending)
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
        <PageHeader title={t('services.visitTitle')} />
        {visit.fetchStatus === 'paused' ? <EmptyState icon={CloudOff} tone="sky" title={t('errors.network')} /> : <LoadingState />}
      </SafeAreaView>
    );
  if (!v)
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
        <PageHeader title={t('services.visitTitle')} />
        <EmptyState icon={Wrench} title={t('services.emptyVisits')} />
      </SafeAreaView>
    );
  const jobs = v.jobs.slice().sort((a, b) => a.sort - b.sort);
  const jobName = (j: (typeof jobs)[number]) => { const jt = jobTypes.find((x) => x.id === j.job_type_id); return jt ? bilingual(jt, arabic) : (j.custom_name ?? '—'); };
  const sp0 = jobs[0] && (specialists.find((x) => x.key === jobs[0].specialist_key) ?? null);
  const specialist = sp0 ? bilingual(sp0, arabic) : jobs[0]?.specialist_name;
  const changes = corrections.flatMap((r) => r.changes.map((x) => ({ ...x, key: `${r.id}${x.field}`, at: r.at })));
  const fixed = stamp ? parts.find((x) => x.lastVisitId === id) : undefined; // the tracked part this visit did
  const next = fixed?.status.dueOdometer != null
    ? t('recordView.nextKm', { km: n(fixed.status.dueOdometer), unit })
    : fixed?.status.dueDate ? t('recordView.nextDate', { date: format(parseISO(fixed.status.dueDate), 'd MMMM yyyy', { locale }) }) : null;
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      {stamp ? <Stack.Screen options={{ gestureEnabled: false }} /> : null}
      <PageHeader title={t('services.visitTitle')} onBack={stamp ? done : undefined} />
      <ScrollView className="flex-1" contentContainerClassName="gap-3 px-6 pb-6 pt-2" showsVerticalScrollIndicator={false}>
        <Receipt
          stamp={stamp}
          title={v.workshop_name || (jobs[0] ? jobName(jobs[0]) : t('services.visitTitle'))}
          subtitle={[specialist, v.workshop_phone].filter(Boolean).join(' · ') || undefined}
          refNo={vehicle ? vehicleName(vehicle) : undefined}
          meta={[
            { label: t('services.date'), value: format(parseISO(v.visit_date), 'd MMMM yyyy', { locale }) },
            ...(v.odometer != null ? [{ label: t('services.odometer'), value: `${n(v.odometer)} ${unit}`, ltr: true }] : []),
          ]}
          lines={jobs.map((j) => {
            const sum = (pick: (type: string) => boolean) => j.line_items.filter((li) => pick(li.type)).reduce((x, li) => x + Number(li.total), 0);
            const labor = sum((x) => x === 'labor');
            const rest = sum((x) => x !== 'labor');
            const jt = jobTypes.find((x) => x.id === j.job_type_id);
            return { key: j.id, art: systemArt(jt?.system_id), name: jobName(j), sub: labor > 0 && rest > 0 ? t('recordView.split', { labor: n(labor), parts: n(rest) }) : undefined, amount: labor + rest || null };
          })}
          total={visitTotals(v).total || null}
          photo={receipt.data?.length ? (
            <View className="flex-row flex-wrap items-center gap-3 pt-3">
              {receipt.data.map((uri) => (
                <Pressable key={uri} accessibilityRole="imagebutton" accessibilityLabel={t('recordView.photo')} onPress={() => setBig(uri)}>
                  <Image source={{ uri }} style={{ width: 48, height: 60, borderRadius: 8 }} contentFit="cover" />
                </Pressable>
              ))}
              <Text variant="tag" style={{ color: '#6B746F' }}>{t('recordView.photo')}</Text>
            </View>
          ) : undefined}
          footer={v.notes ?? undefined}
        />
        {stamp ? (
          <Animated.View entering={FadeInDown.delay(1700)} className="gap-3">
            {fixed ? (
              <Card className="flex-row items-center gap-3 p-4">
                <PartArt nameEn={fixed.art} size={46} />
                <View className="flex-1 gap-1">
                  <Text variant="label">{t('recordView.healthy', { name: arabic ? fixed.name_ar : fixed.name_en })}</Text>
                  {next ? <Text variant="caption" className="text-muted">{next}</Text> : null}
                </View>
              </Card>
            ) : null}
            <Button title={t('recordView.done')} onPress={done} />
          </Animated.View>
        ) : (
          <>
            <View className="flex-row items-center justify-between gap-2">
              <Trust kind={trustOf(v)} />
              {corrections.length ? <Text variant="caption" className="text-teal">{t('history.corrected')}</Text> : null}
            </View>
            {v.needs_review ? (
              <Card className="flex-row items-center gap-3 p-4" onPress={() => router.push({ pathname: '/visit/review-reading', params: { id } })}>
                <Text variant="label" className="flex-1 text-soon">{t('log.checkReading')}</Text>
              </Card>
            ) : null}
            {changes.length ? (
              <View className="gap-2">
                <Label>{t('tl.amendments')}</Label>
                <Card className="gap-3 p-4" onPress={() => router.push({ pathname: '/visit/corrections', params: { id } })}>
                  {changes.map((r, i) => (
                    <View key={r.key} className="flex-row gap-3">
                      <View className={`mt-1.5 h-2.5 w-2.5 rounded-full ${i === changes.length - 1 ? 'bg-ok' : 'bg-tick'}`} />
                      <View className="flex-1 gap-0.5">
                        <Text variant="caption" className="text-muted">{r.label}</Text>
                        <Text variant="caption" className="text-muted" style={{ textDecorationLine: 'line-through', writingDirection: 'ltr' }}>{r.was}</Text>
                        <Text variant="label" className="font-normal" style={{ writingDirection: 'ltr' }}>{r.now}</Text>
                        <Text variant="caption" className="text-muted" style={{ fontSize: 12 }}>{t('tl.correctedOn', { date: format(parseISO(r.at), 'd MMM', { locale }) })}</Text>
                      </View>
                    </View>
                  ))}
                </Card>
                <Text variant="caption" className="mx-1 text-muted" style={{ fontSize: 12.5, lineHeight: 20 }}>{t('tl.keep')}</Text>
              </View>
            ) : null}
            <Button title={t('tl.fix')} variant="secondary" onPress={() => router.push({ pathname: '/add-record', params: { visitId: id } })} />
            <Button title={t('services.deleteVisit')} variant="danger" onPress={confirm} />
          </>
        )}
      </ScrollView>
      <Modal visible={!!big} transparent animationType="fade" onRequestClose={() => setBig(null)}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('recordView.close')} className="flex-1 justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.92)' }} onPress={() => setBig(null)}>
          {big ? <Image source={{ uri: big }} style={{ width: '100%', height: '85%' }} contentFit="contain" /> : null}
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
