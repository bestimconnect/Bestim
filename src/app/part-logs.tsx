import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { router, useLocalSearchParams } from 'expo-router';
import { History, X } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/EmptyState';
import { PartArt } from '@/components/PartArt';
import { Row } from '@/components/timeline/Row';
import { Trust, trustOf } from '@/components/timeline/Trust';
import { PressableScale, Text } from '@/components/ui';
import { useCarPart, useVehicle } from '@/lib/queries';
import { partVisits, useVisits, visitTotals } from '@/lib/services';
import { shadows, useColors } from '@/lib/theme';

const n = (x: number) => x.toLocaleString('en-US');

// Every record of one part, in a sheet over the part page (so it feels like the same page).
export default function PartLogs() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const { bottom } = useSafeAreaInsets();
  const params = useLocalSearchParams<{ vehicleId: string; trackedId?: string; serviceTypeId?: string }>();
  const { vehicle } = useVehicle(params.vehicleId);
  const { part: st } = useCarPart(vehicle, params);
  const visits = useVisits(params.vehicleId).data ?? [];
  const logs = st ? partVisits(visits, st) : [];
  const arabic = i18n.language === 'ar';
  const unit = vehicle ? t(`vehicles.unit.${vehicle.odometer_unit}`) : '';
  // Only this part's job lines count, not the visit's other jobs (a visit matched by lastVisitId alone counts whole).
  const cost = (l: (typeof logs)[number]) => {
    const mine = l.jobs.filter((j) => j.job_type_id === st?.jobTypeId);
    return visitTotals(mine.length ? { ...l, jobs: mine } : l).total;
  };
  const total = logs.reduce((s, l) => s + cost(l), 0);
  return (
    <ScrollView
      className="flex-1 rounded-t-screen border-t border-line bg-sheet"
      contentContainerClassName="gap-4 px-6 pt-6"
      contentContainerStyle={{ paddingBottom: bottom + 16 }}>
      <View className="flex-row items-center gap-3">
        <View className="flex-1 gap-0.5">
          <Text variant="heading" numberOfLines={1}>{st ? (arabic ? st.name_ar : st.name_en) : ''}</Text>
          <Text variant="caption" className="text-muted">{t('history.count', { count: logs.length })} · {n(total)} {t('vehicles.currency')}</Text>
        </View>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('capture.quick.close')} onPress={router.back} hitSlop={5} className="h-11 w-11 items-center justify-center rounded-full bg-white" style={{ boxShadow: shadows.lift }}>
          <X size={20} color={c.ink} />
        </PressableScale>
      </View>
      {logs.length ? (
        <View className="gap-2">
          {logs.map((l) => (
            <Row
              key={l.id}
              leading={<PartArt nameEn={st?.art} size={44} />}
              title={format(parseISO(l.visit_date), 'd MMMM yyyy', { locale: arabic ? ar : enUS })}
              sub={[l.odometer != null ? `${n(l.odometer)} ${unit}` : null, cost(l) ? `${n(cost(l))} ${t('vehicles.currency')}` : null].filter(Boolean).join(' · ')}
              aside={<Trust kind={trustOf(l)} />}
              onPress={() => router.push({ pathname: '/visit/[id]', params: { id: l.id } })}
            />
          ))}
        </View>
      ) : (
        <EmptyState icon={History} title={t('parts.history.empty')} />
      )}
    </ScrollView>
  );
}
