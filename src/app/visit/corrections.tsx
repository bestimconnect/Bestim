import { useRefresh } from '@/components/Refresh';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { LoadingState } from '@/components/EmptyState';
import { DeadEnd } from '@/components/ErrorState';
import { TabHeader } from '@/components/TabHeader';
import { useVisitCorrections } from '@/components/timeline/visitCorrections';
import { Button, Card, FooterBar, Text } from '@/components/ui';
import { useVehicle, useVisit } from '@/lib/queries';

// Screen 19 — Corrections log of a record (a visit): the original values, then one card per correction with its reason.
export default function CorrectionsScreen() {
  const { t, i18n } = useTranslation();
  const refresh = useRefresh();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: visit, isError } = useVisit(id);
  const { vehicle } = useVehicle(visit?.vehicle_id);
  const q = useVisitCorrections(id, t(`vehicles.unit.${(vehicle?.odometer_unit ?? 'km') as 'km'}`));
  const rows = q.rows;

  const locale = i18n.language === 'ar' ? ar : enUS;
  const day = (s: string) => format(parseISO(s), 'd MMMM yyyy', { locale });
  // The original of each field = its "was" in the first correction that changed it.
  const original = new Map<string, (typeof rows)[number]['changes'][number]>();
  for (const r of rows) for (const x of r.changes) if (!original.has(x.field)) original.set(x.field, x);

  if (!visit && isError) return <DeadEnd />; // a link to a missing visit (BUG-057)
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <View className="px-6"><TabHeader title={t('log.corrections.header')} back /></View>
      {!visit || q.isPending ? <LoadingState /> : (
      <ScrollView refreshControl={refresh} className="flex-1" contentContainerClassName="gap-3 px-6 pb-40 pt-3" showsVerticalScrollIndicator={false}>
        <Text variant="title">{t('log.corrections.title')}</Text>
        <Card className="gap-1 p-4">
          <Text variant="label">{t('log.corrections.original', { date: day(visit.created_at) })}</Text>
          {[...original.values()].map((x) => (
            <Text key={x.field} variant="caption" className="text-muted">{`${x.label}: ${x.was}`}</Text>
          ))}
        </Card>
        {rows.map((r) => (
          <Card key={r.id} className="gap-1 p-4">
            <Text variant="label">{t('log.corrections.correction', { date: day(r.at) })}</Text>
            {r.changes.map((x) => (
              <Text key={x.field} variant="caption" className="text-muted">{`${x.label}: ${x.now}`}</Text>
            ))}
            {r.reason && r.reason !== '-' ? <Text variant="caption" className="text-muted">{t('log.corrections.reason', { reason: r.reason })}</Text> : null}
          </Card>
        ))}
        <Text variant="body" className="text-muted">{t('log.corrections.footnote')}</Text>
      </ScrollView>
      )}
      <FooterBar inset={false}>
        <Button variant="secondary" title={t('log.corrections.back')} onPress={router.back} />
      </FooterBar>
    </SafeAreaView>
  );
}
