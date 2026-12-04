import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { EmptyState, LoadingState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { toast, toastError } from '@/components/Toast';
import { Label } from '@/components/timeline/Row';
import { Trust, trustOf } from '@/components/timeline/Trust';
import { useVisitCorrections } from '@/components/timeline/visitCorrections';
import { Button, Card, Text } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { sheet } from '@/lib/sheet';
import { useVehicle, useVisit } from '@/lib/queries';
import { refreshRecords } from '@/lib/removeRecord';
import { bilingual, useJobTypes, useSpecialists, visitTotals } from '@/lib/services';
import { supabase } from '@/lib/supabase';
import { Wrench } from 'lucide-react-native';

// Record details (v2 flow 12 "Visit details", merged with the old log details, design 3.9): date, odometer, workshop, the trust
// label, receipt, each job with its specialist and line items, the money split and total, the amendments (the original is
// always kept). Delete is soft (30 days, restore from Recently deleted) with Undo.
const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });

export default function VisitScreen() {
  const { t, i18n } = useTranslation();
  const arabic = i18n.language === 'ar';
  const locale = arabic ? ar : enUS;
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const visit = useVisit(id);
  const [allNotes, setAllNotes] = useState(false); // long notes show 2 lines until tapped (C#26)
  const v = visit.data;
  const { vehicle } = useVehicle(v?.vehicle_id);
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

  if (visit.isPending) return <LoadingState />;
  if (!v)
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
        <PageHeader title={t('services.visitTitle')} />
        <EmptyState icon={Wrench} title={t('services.emptyVisits')} />
      </SafeAreaView>
    );
  const totals = visitTotals(v);
  const money = (x: number) => `${n(x)} ${t('expenses.currency')}`; // every amount says ج.م (SC-24.a)
  const row = (label: string, value: string, lines: number | undefined = 2) => (
    <View className="flex-row items-center justify-between gap-3 py-1.5">
      <Text variant="body-sm" className="text-muted">{label}</Text>
      <Text variant="body-sm" className="flex-1 text-end" numberOfLines={lines}>{value}</Text>
    </View>
  );
  const changes = corrections.flatMap((r) => r.changes.map((x) => ({ ...x, key: `${r.id}${x.field}`, at: r.at })));
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader title={t('services.visitTitle')} sub={v.workshop_name ?? undefined} />
      <ScrollView className="flex-1" contentContainerClassName="gap-3 px-6 pb-6 pt-2" showsVerticalScrollIndicator={false}>
        <View className="flex-row items-center justify-between gap-2">
          <Trust kind={trustOf(v)} />
          {corrections.length ? <Text variant="caption" className="text-teal">{t('history.corrected')}</Text> : null}
        </View>
        {v.needs_review ? (
          <Card className="flex-row items-center gap-3 p-4" onPress={() => router.push({ pathname: '/visit/review-reading', params: { id } })}>
            <Text variant="label" className="flex-1 text-soon">{t('log.checkReading')}</Text>
          </Card>
        ) : null}
        <Card className="px-4 py-2.5">
          {row(t('services.date'), format(parseISO(v.visit_date), 'd MMMM yyyy', { locale }))}
          {v.odometer != null ? row(t('services.odometer'), `${n(v.odometer)} ${unit}`) : null}
          {v.workshop_name ? row(t('services.workshop'), v.workshop_name) : null}
          {row(t('services.source'), t(`tl.trust.${trustOf(v)}`))}
          {v.workshop_phone ? row(t('services.phone'), v.workshop_phone) : null}
          {v.notes ? (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: allNotes }} onPress={() => setAllNotes(!allNotes)}>
              {row(t('services.notes'), v.notes, allNotes ? undefined : 2)}
            </Pressable>
          ) : null}
        </Card>
        {receipt.data?.length ? (
          <Card className="flex-row flex-wrap items-center gap-3.5 p-4">
            {receipt.data.map((uri) => <Image key={uri} source={{ uri }} style={{ width: 56, height: 70, borderRadius: 10 }} contentFit="cover" />)}
            <Text variant="caption" className="text-muted">{t('tl.receipt')}</Text>
          </Card>
        ) : null}
        {v.jobs
          .slice()
          .sort((a, b) => a.sort - b.sort)
          .map((j) => {
            const jt = jobTypes.find((x) => x.id === j.job_type_id);
            const sp = specialists.find((x) => x.key === j.specialist_key);
            return (
              <Card key={j.id} className="gap-1 p-4">
                <Text variant="label">{jt ? bilingual(jt, arabic) : (j.custom_name ?? '—')}</Text>
                <Text variant="caption" className="text-muted">{sp ? bilingual(sp, arabic) : (j.specialist_name ?? '')}</Text>
                <View className="my-1.5 h-px bg-line" />
                {j.line_items.filter((li) => li.type !== 'labor' || Number(li.total) > 0).map((li) => ( // a total-only job's "labour 0" line says nothing
                  <View key={li.id} className="flex-row items-center justify-between gap-3 py-1">
                    <Text variant="body-sm" className="flex-1" numberOfLines={2}>{li.name}{li.qty > 1 ? ` × ${n(li.qty)}` : ''}</Text>
                    <Text variant="body-sm">{money(Number(li.total))}</Text>
                  </View>
                ))}
              </Card>
            );
          })}
        {totals.total > 0 ? (
          <Card className="px-4 py-2.5">
            {totals.labor ? row(t('services.labor'), money(totals.labor)) : null}
            {totals.parts ? row(t('services.parts'), money(totals.parts)) : null}
            {totals.consumables ? row(t('services.consumables'), money(totals.consumables)) : null}
            {totals.other ? row(t('services.other'), money(totals.other)) : null}
            <View className="my-1.5 h-px bg-line" />
            <View className="flex-row items-center justify-between py-1.5">
              <Text variant="label">{t('services.total')}</Text>
              <Text variant="label">{money(totals.total)}</Text>
            </View>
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
      </ScrollView>
    </SafeAreaView>
  );
}
