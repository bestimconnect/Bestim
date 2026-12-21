import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { AlarmClock, Droplet, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { LoadingState } from '@/components/EmptyState';
import { DeadEnd, ErrorState } from '@/components/ErrorState';
import { PartArt } from '@/components/PartArt';
import { useRefresh } from '@/components/Refresh';
import { TabHeader } from '@/components/TabHeader';
import { Num } from '@/components/timeline/Num';
import { Label, Row } from '@/components/timeline/Row';
import { Ticks } from '@/components/timeline/Ticks';
import { Trust, trustOf } from '@/components/timeline/Trust';
import { pace, weeksLeft } from '@/components/timeline/pace';
import { Button, Card, FooterBar, Text } from '@/components/ui';
import { lifeFraction } from '@/lib/parts';
import { openCapture } from '@/lib/reading';
import { snoozePart } from '@/lib/snooze';
import { useCarPart, useOdometerReadings, useVehicle } from '@/lib/queries';
import { partVisits, useVisitLabel, useVisits } from '@/lib/services';
import { useColors } from '@/lib/theme';

// One screen for a part's status (Part detail + Reminder detail, merged: Q107). v2 design flow 5, screen 4.
// Opened with ?vehicleId=&trackedId= (old notifications and widgets: &serviceTypeId=, mapped to the job).
const n = (x: number) => x.toLocaleString('en-US');

export default function PartScreen() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const refresh = useRefresh();
  const params = useLocalSearchParams<{ vehicleId: string; trackedId?: string; serviceTypeId?: string }>();
  const { vehicle, isPending: vehiclesPending, refetch: refetchVehicles, isRefetching } = useVehicle(params.vehicleId);
  const { part, isPending } = useCarPart(vehicle, params);
  const visits = useVisits(params.vehicleId).data ?? [];
  const label = useVisitLabel(i18n.language === 'ar');
  const readings = useOdometerReadings(params.vehicleId).data ?? [];
  const [busy, setBusy] = useState(false);
  if (!vehicle && !vehiclesPending) return <ErrorState onRetry={refetchVehicles} retrying={isRefetching} />;
  if (vehicle && !part && !isPending) return <DeadEnd />; // R3-007: a part that is not there is not a loading failure
  if (!vehicle || !part) return <SafeAreaView className="flex-1 bg-paper"><LoadingState /></SafeAreaView>;

  const arabic = i18n.language === 'ar';
  const locale = arabic ? ar : enUS;
  const unit = t(`vehicles.unit.${vehicle.odometer_unit}`);
  const mine = partVisits(visits, part); // newest first
  const status = part.status;
  const km = part.intervalKm;
  const months = part.intervalMonths;
  const name = arabic ? part.name_ar : part.name_en;
  const snoozedUntil = part?.snoozedUntil;
  const canSnooze = status != null && status.state !== 'ok' && !snoozedUntil;
  const tone = status.state === 'overdue' ? 'late' : status.state === 'soon' ? 'soon' : 'ok';
  const life = status ? (status.state === 'overdue' ? 0 : 1 - lifeFraction(status, km).used) : null; // same math as the part rows: 1 - max(km used, months used), 0..1
  const perDay = pace(readings);
  const weeks = status ? weeksLeft(status, perDay) : null;
  const used = status.remainingKm != null && km != null ? Math.max(0, km - status.remainingKm) : null; // not capped at the interval: overdue reads 20,100 of 20,000 (BUG-023)
  // R3-008: when time (not distance) is what makes the part due, the page says so: the date under the number, and a day count instead of "0 km used".
  const byTime = !!status.dueDate && months != null && lifeFraction(status, km).by === 'days';
  const daysLeft = byTime ? differenceInCalendarDays(parseISO(status.dueDate!), new Date()) : 0;
  const daysTotal = byTime ? Math.round(months! * 30.4) : 0;
  const word = { ok: t('tl.good'), soon: t('tl.dueSoon'), late: t('tl.overdueWord') }[tone];
  const wordTone = { ok: 'bg-okTint text-ok', soon: 'bg-soonTint text-soon', late: 'bg-lateTint text-late' }[tone];

  const snooze = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBusy(true);
    await snoozePart(part.id, true, !!snoozedUntil);
    setBusy(false);
  };
  const done = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    openCapture({ vehicleId: vehicle.id, trackedId: part.id });
  };
  const next = status.dueOdometer;

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <View className="px-6"><TabHeader title={name} back /></View>
      <ScrollView refreshControl={refresh} className="flex-1" contentContainerClassName="gap-2 px-6 pb-40 pt-3" showsVerticalScrollIndicator={false}>
        {status && life != null ? (
          <Card className="gap-3 p-4">
            <View className="flex-row items-center gap-2">
              <Droplet size={15} color={c.muted} />
              <Text variant="caption" className="text-muted">{t('tl.life', { name })}</Text>
            </View>
            <View className="flex-row items-end justify-between">
              <Num value={String(Math.round(life * 100))} unit="%" size={54} />
              <PartArt nameEn={part.art} size={84} state={status.state === 'overdue' ? 'late' : status.state} />
            </View>
            <Ticks n={14} on={Math.round(life * 14)} tone={tone} height={46} />
            <View className="flex-row items-center justify-between">
              <Text variant="label" className="font-normal">
                {byTime ? t('tl.dueBy', { date: format(parseISO(status.dueDate!), 'd MMM yyyy', { locale }) }) : status.remainingKm != null ? (status.remainingKm >= 0 ? t('tl.kmLeft', { n: n(status.remainingKm), u: unit }) : t('tl.overBy', { n: n(-status.remainingKm), u: unit }))
                  : status.dueDate ? format(parseISO(status.dueDate), 'd MMM yyyy', { locale }) : ''}
              </Text>
              <View className={`rounded-full px-2.5 py-1 ${wordTone.split(' ')[0]}`}>
                <Text variant="caption" className={wordTone.split(' ')[1]} style={{ fontSize: 11.5 }}>{word}</Text>
              </View>
            </View>
            {weeks != null && weeks > 0 && status.state !== 'overdue' ? (
              <Text variant="caption" className="text-muted" style={{ fontSize: 12.5 }}>
                {perDay ? t('tl.pace', { count: weeks, n: n(Math.round(perDay)), u: unit }) : t('tl.about', { count: weeks })}
              </Text>
            ) : null}
            {snoozedUntil ? <Text variant="caption" className="text-muted">{t('tl.snoozedUntil', { date: format(parseISO(snoozedUntil), 'd MMM', { locale }) })}</Text> : null}
          </Card>
        ) : null}
        {part.lastKm != null || part.lastDate ? (
          <View className="flex-row gap-2">
            {([[t('tl.lastChange'), part.lastKm], [t('tl.nextChange'), next]] as const).map(([label, v]) => (
              <Card key={label} className="flex-1 gap-2 px-4 py-3.5">
                <Text variant="caption" className="text-muted">{label}</Text>
                {v != null ? <Num value={n(v)} unit={unit} size={26} /> : <Text variant="label" className="text-muted">—</Text>}
              </Card>
            ))}
          </View>
        ) : null}
        {byTime ? (
          <Text variant="caption" className="mx-1 mt-1 text-muted" style={{ fontSize: 12, lineHeight: 19 }}>{t('tl.howTime', { used: Math.min(Math.max(daysTotal - daysLeft, 0), Math.max(daysTotal, daysTotal - daysLeft)), total: daysTotal })}</Text>
        ) : used != null && km != null ? (
          <Text variant="caption" className="mx-1 mt-1 text-muted" style={{ fontSize: 12, lineHeight: 19 }}>{t('tl.how', { used: n(used), total: n(km), u: unit })}</Text>
        ) : months != null && km == null ? (
          <Text variant="caption" className="mx-1 mt-1 text-muted">{t('parts.every')}: {t('parts.months', { m: months })}</Text>
        ) : null}
        {mine.length ? (
          <View className="gap-2">
            <Label>{t('tl.history')}</Label>
            {mine.slice(0, 2).map((l) => (
              <Row
                key={l.id}
                leading={<PartArt nameEn={part.art} size={44} />}
                title={label.title(l)}
                sub={[format(parseISO(l.visit_date), 'd MMM', { locale }), l.odometer != null ? `${n(l.odometer)} ${unit}` : null].filter(Boolean).join(' · ')}
                aside={<Trust kind={trustOf(l)} />}
                onPress={() => router.push({ pathname: '/visit/[id]', params: { id: l.id } })}
              />
            ))}
            {mine.length > 2 ? <Button variant="ghost" title={t('parts.viewLogs')} onPress={() => router.push({ pathname: '/part-logs', params: { vehicleId: vehicle.id, trackedId: part.id } })} /> : null}
          </View>
        ) : null}
      </ScrollView>
      <FooterBar inset={false}>
        <Button icon={<Plus size={20} color={c.onbtn} />} title={t('tl.logChange')} onPress={done} />
        {canSnooze || snoozedUntil ? <Button variant="ghost" icon={<AlarmClock size={20} color={c.teal} />} title={t(snoozedUntil ? 'tl.unsnooze' : 'reminders.snooze')} loading={busy} onPress={snooze} /> : null}
      </FooterBar>
    </SafeAreaView>
  );
}
