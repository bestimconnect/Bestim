import { router } from 'expo-router';
import { Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Wrench } from 'lucide-react-native';

import { EmptyState, LoadingState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Card, Chip, PressableScale, Segment, Text, Ticks } from '@/components/ui';
import { useCarParts, useCurrentVehicle } from '@/lib/queries';
import { bilingual, useJobTypes, useSpecialists, useSystems, usePartSearch, useVisits, visitTotals, type CatalogPick } from '@/lib/services';
import { partLife } from '@/lib/health';
import { useColors } from '@/lib/theme';

// v2 flow 12 "Services": the tracked parts of the car grouped by system (health %, km left, tick bar), and every visit with filters.
// Opened from the Timeline header. A visit opens /visit/<id>. The search icon picks a job or part and filters the visits to it.
const n = (x: number) => x.toLocaleString('en-US');

export default function ServicesScreen() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const arabic = i18n.language === 'ar';
  const { vehicle } = useCurrentVehicle();
  const [seg, setSeg] = useState<'tracked' | 'visits'>('tracked');
  const [specialist, setSpecialist] = useState<string | null>(null);
  const [part, setPart] = useState<CatalogPick | null>(null);
  const tracked = useCarParts(vehicle); // the same parts as Home and Timeline, so they agree by construction
  const visits = useVisits(vehicle?.id);
  const systems = useSystems().data ?? [];
  const jobTypes = useJobTypes().data ?? [];
  const specialists = useSpecialists().data ?? [];
  const items = tracked.parts;
  const unit = t(`vehicles.unit.${(vehicle?.odometer_unit ?? 'km') as 'km'}`);

  const bySystem = systems
    .map((s) => ({ s, rows: items.filter((i) => i.systemId === s.id) }))
    .filter((g) => g.rows.length);

  const search = () => {
    usePartSearch.setState({ vehicleId: vehicle?.id, pops: 2, onPick: (p) => { setPart(p); setSeg('visits'); } });
    router.push('/part-search');
  };

  const shown = (visits.data ?? []).filter(
    (v) =>
      (!specialist || v.jobs.some((j) => j.specialist_key === specialist)) &&
      (!part || v.jobs.some((j) => (part.kind === 'job' ? j.job_type_id === part.id : j.line_items.some((li) => li.catalog_item_id === part.id)))),
  );
  const used = specialists.filter((sp) => (visits.data ?? []).some((v) => v.jobs.some((j) => j.specialist_key === sp.key)));
  const jobName = (j: NonNullable<typeof visits.data>[number]['jobs'][number]) => {
    const jt = jobTypes.find((x) => x.id === j.job_type_id);
    return jt ? bilingual(jt, arabic) : (j.custom_name ?? '—');
  };

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader
        title={t('services.title')}
        right={
          <PressableScale accessibilityRole="button" accessibilityLabel={t('services.search')} onPress={search} hitSlop={5} className="h-11 w-11 items-center justify-center rounded-full bg-white">
            <Search size={20} color={c.ink} />
          </PressableScale>
        }
      />
      <View className="px-6 pb-3 pt-1">
        <Segment value={seg} onChange={setSeg} options={[{ value: 'tracked', label: t('services.tracked') }, { value: 'visits', label: t('services.visits') }]} />
      </View>
      {tracked.isPending || visits.isPending ? (
        <LoadingState />
      ) : (
        <ScrollView className="flex-1" contentContainerClassName="gap-3 px-6 pb-8" showsVerticalScrollIndicator={false}>
          {seg === 'tracked' ? (
            bySystem.length === 0 ? (
              <EmptyState icon={Wrench} title={t('services.emptyTracked')} />
            ) : (
              bySystem.map(({ s, rows }) => (
                <View key={s.id} className="gap-2">
                  <Text variant="caption" className="px-1 text-muted">{bilingual(s, arabic)}</Text>
                  {rows.map((i) => {
                    const { state, remainingKm: km, remainingDays: days } = i.status;
                    const tone = state === 'overdue' ? 'late' : state === 'soon' ? 'soon' : 'ok';
                    const pct = Math.round(partLife(i) * 100);
                    const left =
                      km != null && km <= 0 ? t('services.overdueBy', { n: n(-km) })
                        : km != null ? `${t('services.kmLeft', { n: n(km) })}`.replace(/km|كم/, unit)
                        : days != null && days <= 0 ? t('services.overdueDays', { n: n(-days) })
                        : t('services.daysLeft', { n: n(days ?? 0) });
                    return (
                      <Card key={i.id} onPress={() => vehicle && router.push({ pathname: '/part', params: { vehicleId: vehicle.id, trackedId: i.id } })} className="gap-2 p-3.5">
                        <View className="flex-row items-center justify-between gap-2">
                          <Text variant="label" className="flex-1" numberOfLines={1}>{bilingual(i, arabic)}</Text>
                          <Text variant="label" className={tone === 'late' ? 'text-late' : tone === 'soon' ? 'text-soon' : 'text-ok'}>{pct}%</Text>
                        </View>
                        <Ticks on={Math.round((pct / 100) * 12)} tone={tone} height={14} />
                        <Text variant="caption" className="text-muted">{left}</Text>
                      </Card>
                    );
                  })}
                </View>
              ))
            )
          ) : (
            <>
              {part ? (
                <View className="flex-row">
                  <Chip label={t('services.showing', { name: bilingual(part, arabic) })} a11y={`${t('services.showing', { name: bilingual(part, arabic) })}, ${t('history.removeFilter')}`} selected icon={X} onPress={() => setPart(null)} />
                </View>
              ) : null}
              {used.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
                  <Chip label={t('services.all')} selected={!specialist} onPress={() => setSpecialist(null)} />
                  {used.map((sp) => <Chip key={sp.key} label={bilingual(sp, arabic)} selected={specialist === sp.key} onPress={() => setSpecialist(specialist === sp.key ? null : sp.key)} />)}
                </ScrollView>
              ) : null}
              {shown.length === 0 ? (
                <EmptyState icon={Wrench} title={t(visits.data?.length ? 'services.emptyFiltered' : 'services.emptyVisits')} />
              ) : (
                shown.map((v) => (
                  <Card key={v.id} onPress={() => router.push({ pathname: '/visit/[id]', params: { id: v.id } })} className="gap-1 p-3.5">
                    <View className="flex-row items-center justify-between gap-2">
                      <Text variant="label" numberOfLines={1} className="flex-1">{v.workshop_name || v.jobs.map(jobName).join('، ')}</Text>
                      <Text variant="label">{visitTotals(v).total ? n(visitTotals(v).total) : ''}</Text>
                    </View>
                    <Text variant="caption" className="text-muted" numberOfLines={2}>
                      {format(parseISO(v.visit_date), 'd MMM yyyy', { locale: arabic ? ar : enUS })}
                      {v.odometer != null ? ` · ${n(v.odometer)} ${unit}` : ''}
                      {` · ${v.jobs.length === 1 ? t('services.jobsOne') : t('services.jobsN', { n: v.jobs.length })}`}
                    </Text>
                    <Text variant="caption" className="text-muted" numberOfLines={1}>{v.jobs.map(jobName).join('، ')}</Text>
                  </Card>
                ))
              )}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
