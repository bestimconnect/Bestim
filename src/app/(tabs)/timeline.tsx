import { useRefresh } from '@/components/Refresh';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { type Mutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, useRoute } from 'expo-router';
import { Check, ChevronLeft, ChevronRight, Clock, Gauge, Wrench, ListFilter, SearchX, TriangleAlert, WifiOff, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { I18nManager, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/EmptyState';
import { ErrorState, useShowSavedAction } from '@/components/ErrorState';
import { PartArt } from '@/components/PartArt';
import { TabHeader } from '@/components/TabHeader';
import { useTabBarSpace } from '@/components/TabBar';
import { VoiceQueueCard } from '@/components/VoiceQueueCard';
import { ItemSheet } from '@/components/timeline/ItemSheet';
import { Label, Row } from '@/components/timeline/Row';
import { Segments } from '@/components/timeline/Segments';
import { Trust, trustOf } from '@/components/timeline/Trust';
import { pace, weeksLeft } from '@/components/timeline/pace';
import { DEFAULT_PREF, prefKey, useSchedulePrefs } from '@/components/timeline/schedulePrefs';
import { useOnline } from '@/lib/online';
import { Button, Card, Chip, Choice, FooterBar, PressableScale, Text } from '@/components/ui';
import { openCapture } from '@/lib/reading';
import { useSession } from '@/lib/session';
import { carLog, scopeOf, type Kind } from '@/lib/carLog';
import { consumption } from '@/lib/fuel';
import { useCarParts, useCurrentVehicle, useExpenses, useFuelFills, useOdometerReadings, useRecordCategories, useServiceJobMap, type Part } from '@/lib/queries';
import { useCorrectedVisits, useJobTypes, useSystems, useVisitLabel, useVisits, visitTotals } from '@/lib/services';
import { SAVE_KEYS } from '@/lib/queryClient';
import { type SaveLogInput } from '@/lib/saveLog';
import { type SaveVisitInput } from '@/lib/saveVisit';
import { pickOption, type PickOption } from '@/lib/sheet';
import { shadows, useColors } from '@/lib/theme';

// Timeline tab (v2 flow 5): "Coming up" = parts by how soon they are due, "Done" = the car log (visits, costs, readings).
// Both read the one record book (visits + tracked items, BUG-006), the same data as Home and Services.
// The same screen is the /history route (opened from links): there it has a back button and an add button.
const n = (x: number) => x.toLocaleString('en-US');
const KINDS: Kind[] = ['all', 'maintenance', 'cost', 'reading'];
const PAGE = 50; // rows shown at a time: a long history would otherwise render every row at once

export default function TimelineScreen() {
  const { t, i18n } = useTranslation();
  const refresh = useRefresh();
  const c = useColors();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ vehicleId?: string; filter?: string; item?: string; seg?: 'up' }>(); // filter: a category, subcategory or service id; seg=up: Home's "View all" (BUG-042)
  const { vehicle: current } = useCurrentVehicle();
  const vehicleId = p.vehicleId ?? current?.id;
  const me = useSession()?.user.id; // R4-B-05: only the person who added a record can review it
  const logs = useVisits(vehicleId);
  const corrected = useCorrectedVisits().data ?? [];
  const label = useVisitLabel(i18n.language === 'ar');
  const jobMap = useServiceJobMap().data;
  const { parts } = useCarParts(current && current.id === vehicleId ? current : undefined);
  const costs = (useExpenses().data ?? []).filter((e) => e.vehicle_id === vehicleId);
  const readings = useOdometerReadings(vehicleId).data ?? [];
  const systems = useSystems().data ?? [];
  const systemOf = Object.fromEntries((useJobTypes().data ?? []).map((j) => [j.id, j.system_id]));
  const tree = useRecordCategories().data ?? [];
  const onShowSaved = useShowSavedAction();
  // This screen's own route, not the top one: a sheet opened over the tab changed the path and swapped ☰ for a back arrow (BUG-031).
  const tab = useRoute().name === 'timeline';
  const space = useTabBarSpace();
  const [seg, setSeg] = useState<'up' | 'done'>(p.filter ? 'done' : 'up');
  const [kind, setKind] = useState<Kind>('all');
  const [shown, setShown] = useState(PAGE);
  const [filterId, setFilterId] = useState<string | null>(p.filter ?? null);
  const [item, setItem] = useState<Part | null>(null);
  const online = useOnline();
  const prefs = useSchedulePrefs((x) => x.prefs);
  const prefOf = (x: Part) => prefs[prefKey(vehicleId ?? '', x.id)] ?? DEFAULT_PREF;
  // An alert for a licence or insurance opens that item here: /timeline?item=<tracked item id> (older inbox rows: a service id, through the map).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const hit = p.item ? parts.find((x) => x.id === p.item || (x.jobTypeId && x.jobTypeId === jobMap?.[p.item!])) : null;
    if (hit) {
      setSeg('up');
      setItem(hit);
      router.setParams({ item: undefined });
    }
  }, [p.item, parts, jobMap]);
  useEffect(() => {
    if (p.seg !== 'up') return;
    setSeg('up');
    router.setParams({ seg: undefined });
  }, [p.seg]);
  /* eslint-enable react-hooks/set-state-in-effect */
  // Q45: records and visits written offline wait in the mutation queue until they sync. One that failed when it was finally sent
  // stays here with Try again / Discard instead of vanishing (BUG-010).
  const queued = useMutationState({
    filters: { predicate: (m) => SAVE_KEYS.has(String(m.options.mutationKey?.[0])) && m.state.status !== 'success' },
    select: (m) => m as Mutation<unknown, Error, SaveLogInput | SaveVisitInput>,
  }).filter((m) => { const v = m.state.variables; return v && ('vehicleId' in v ? v.vehicleId : v.vehicle_id) === vehicleId; });
  const resend = (m: Mutation<unknown, Error, SaveLogInput | SaveVisitInput>) => {
    const cache = qc.getMutationCache();
    cache.remove(m);
    cache.build(qc, { mutationKey: m.options.mutationKey }).execute(m.state.variables!).catch(() => {}); // a new failure shows here again
  };

  const arabic = i18n.language === 'ar';
  const locale = arabic ? ar : enUS;
  const name = (x: { name_en: string; name_ar: string }, other = false) => (arabic !== other ? x.name_ar : x.name_en);
  const unit = t(`vehicles.unit.${(current?.odometer_unit ?? 'km') as 'km'}`);
  const perDay = pace(readings);
  // The filter list: each system (a job's system, so every job has one), whole-car/own-named jobs, then running-cost categories.
  const options: PickOption[] = [
    ...systems.map((x) => ({ id: `s${x.id}`, label: name(x), hint: t('history.level.system'), also: name(x, true) })),
    { id: 's0', label: t('history.wholeCar'), hint: t('history.level.system') },
    ...tree
      .filter((x, i) => x.expense_code && tree.findIndex((y) => y.expense_code === x.expense_code) === i)
      .map((x) => ({ id: `c${x.expense_code}`, label: name(x), hint: t('history.level.cost'), also: name(x, true) })),
  ];
  // Fuel: the litres per 100 km of each full tank that closed a pair (src/lib/fuel.ts).
  const fuel = consumption(useFuelFills(vehicleId).data ?? []);
  const perFill = (id: string) => {
    const f = fuel?.byFill.get(id);
    return f ? t('fuel.perFill', { n: f.lPer100.toLocaleString('en-US', { maximumFractionDigits: 1 }) }) : null;
  };
  const chip = options.find((o) => o.id === filterId);

  const entries = carLog(logs.data ?? [], costs, readings, kind, scopeOf(filterId, systemOf));
  const groups: { month: string; items: typeof entries }[] = [];
  for (const e of entries.slice(0, shown)) {
    const month = format(parseISO(e.date), 'MMMM yyyy', { locale });
    const last = groups[groups.length - 1];
    if (last?.month === month) last.items.push(e);
    else groups.push({ month, items: [e] });
  }
  const empty = logs.isSuccess && !carLog(logs.data, costs, readings, 'all', null).length && !queued.length;
  const review = (logs.data ?? []).find((l) => l.needs_review && l.user_id === me);

  // Coming up: overdue, due soon (this month), the rest. Flow 8 "all clear": nothing overdue or soon.
  // Q178: a snoozed part sits in its own "مؤجّلة" group, not under overdue.
  const clear = parts.length > 0 && parts.every((x) => x.status.state === 'ok' || x.snoozedUntil);
  const due: [string, Part[]][] = [
    [t('tl.overdue'), parts.filter((x) => x.status.state === 'overdue' && !x.snoozedUntil)],
    [t('tl.thisMonth'), parts.filter((x) => (x.status.state === 'soon' && !x.snoozedUntil) || (x.status.state === 'ok' && x.status.remainingKm != null && x.status.remainingKm <= prefOf(x).remindKm))],
    [clear ? t('home.clear.next') : t('tl.later'), parts.filter((x) => x.status.state === 'ok' && !(x.status.remainingKm != null && x.status.remainingKm <= prefOf(x).remindKm))],
    [t('tl.snoozed'), parts.filter((x) => x.status.state !== 'ok' && x.snoozedUntil)],
  ];
  const when = (x: Part) => {
    const s = x.status;
    if (x.snoozedUntil) return t('tl.snoozed'); // BUG-022: a snoozed part says so, whatever its state
    if (s.state === 'overdue')
      return s.remainingDays != null && s.remainingDays < 0 ? t('tl.late', { count: -s.remainingDays }) : t('tl.overBy', { n: n(Math.abs(s.remainingKm ?? 0)), u: unit });
    const w = weeksLeft(s, prefOf(x).predict ? perDay : null);
    if (w == null) return '';
    if (w > 0) return t('tl.inWeeks', { count: w });
    return s.remainingDays != null && s.remainingDays > 0 ? t('tl.inDays', { count: s.remainingDays }) : t('tl.soon');
  };
  const dueAt = (x: Part) =>
    x.status.dueOdometer != null ? t('tl.at', { n: n(x.status.dueOdometer), u: unit }) : x.status.dueDate ? format(parseISO(x.status.dueDate), 'd MMM yyyy', { locale }) : '';

  if (logs.isError && !logs.data) return <ErrorState onRetry={logs.refetch} retrying={logs.isRefetching} onShowSaved={onShowSaved} />;
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
      <View className="gap-3 px-6">
        <TabHeader title={t('tabs.timeline')} back={tab ? false : 'home'} />
        <Segments value={seg} onChange={setSeg} options={[{ value: 'up', label: t('tl.up') }, { value: 'done', label: t('tl.done') }]} />
        <PressableScale scale={0.99} accessibilityRole="button" accessibilityLabel={t('tl.servicesRow')} onPress={() => router.push('/services')} className="min-h-12 flex-row items-center gap-2.5 rounded-2xl bg-white px-3.5" style={{ boxShadow: shadows.ring }}>
          <Wrench size={18} color={c.ink} />
          <Text variant="label" className="flex-1">{t('tl.servicesRow')}</Text>
          {I18nManager.isRTL ? <ChevronLeft size={18} color={c.muted} /> : <ChevronRight size={18} color={c.muted} />}
        </PressableScale>
      </View>
      <ScrollView refreshControl={refresh} className="flex-1" contentContainerClassName="gap-2 px-6 pb-6 pt-3" contentContainerStyle={tab ? { paddingBottom: space } : undefined} showsVerticalScrollIndicator={false}>
        {!online ? (
          <Card tone="amber" className="flex-row items-center gap-3 p-3.5">
            <View className="h-10 w-10 items-center justify-center rounded-full bg-white"><WifiOff size={18} color={c.soon} /></View>
            <View className="flex-1">
              <Text variant="label" className="font-normal">{t('tl.offlineTitle')}</Text>
              <Text variant="caption" className="text-muted">{t('tl.offlineBody')}</Text>
            </View>
          </Card>
        ) : null}
        {vehicleId ? <VoiceQueueCard vehicleId={vehicleId} /> : null}
        {seg === 'up' ? (
          <>
            {review ? (
              <Card className="gap-2 p-3.5">
                <View style={{ boxShadow: `0 0 0 1.5px ${c.soon}`, borderRadius: 24, position: 'absolute', inset: 0 }} pointerEvents="none" />
                <Text variant="caption" className="text-muted" style={{ fontSize: 12 }}>{t('tl.eye')}</Text>
                <View className="flex-row items-center gap-3">
                  <View className="h-[38px] w-[38px] items-center justify-center rounded-full bg-soon"><TriangleAlert size={18} color="#FFFFFF" /></View>
                  <View className="flex-1">
                    <Text variant="label" className="font-normal">{t('tl.eyeTitle')}</Text>
                    <Text variant="caption" className="text-muted" numberOfLines={2}>{t('tl.eyeSub', { n: n(review.odometer ?? 0), u: unit })}</Text>
                  </View>
                  <Button size="sm" title={t('tl.review')} onPress={() => router.push({ pathname: '/visit/review-reading', params: { id: review.id } })} />
                </View>
              </Card>
            ) : null}
            {clear ? (
              <Card className="items-center gap-1 px-4 py-6">
                <View className="h-[88px] w-[88px] items-center justify-center rounded-full bg-lime"><Check size={40} color="#171B19" strokeWidth={2} /></View>
                <Text variant="heading" className="mt-3">{t('home.clear.title')}</Text>
                <Text variant="caption" className="text-center text-muted">{t('home.clear.body')}</Text>
              </Card>
            ) : null}
            {parts.length === 0 && logs.isSuccess ? <EmptyState icon={SearchX} title={t('tl.nothingUp')} body={t('tl.nothingUpBody')} action={logs.data.length ? undefined : t('history.emptyCta')} onAction={() => openCapture({ vehicleId })} /> : null}
            {due.map(([label, list]) =>
              list.length ? (
                <View key={label} className="gap-2">
                  <Label>{label}</Label>
                  {list.map((x) => (
                    <Row
                      key={x.id}
                      leading={<PartArt nameEn={x.art} size={50} state={x.snoozedUntil && x.status.state !== 'ok' ? 'ok' : x.status.state === 'overdue' ? 'late' : x.status.state} />}
                      title={name(x)}
                      sub={dueAt(x)}
                      aside={<Text variant="caption" className={x.status.state === 'overdue' && !x.snoozedUntil ? 'text-late' : 'text-muted'} style={{ fontSize: 12 }}>{when(x)}</Text>}
                      onPress={() => setItem(x)}
                    />
                  ))}
                </View>
              ) : null,
            )}
          </>
        ) : empty ? (
          <EmptyState icon={SearchX} title={t('history.emptyTitle')} body={t('history.emptyBody')} action={t('history.emptyCta')} onAction={() => openCapture({ vehicleId })} />
        ) : (
          <>
            <View className="flex-row items-center gap-2">
              <View className="flex-1"><Choice value={kind} onChange={(k) => { setKind(k); setShown(PAGE); }} options={KINDS.map((k) => ({ value: k, label: t(`history.kind.${k}`) }))} /></View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('history.filter')}
                hitSlop={5}
                onPress={() => pickOption({ title: t('history.filter'), options, allowCustom: false, onPick: ({ id }) => { setFilterId(id); setShown(PAGE); } })}
                className={`h-11 w-11 items-center justify-center rounded-full ${chip ? 'bg-lime' : 'bg-white'}`}
                style={{ boxShadow: shadows.ring }}>
                <ListFilter size={20} color={chip ? '#222E29' : c.ink} />
              </Pressable>
            </View>
            {chip ? (
              <View className="flex-row">
                <Chip label={chip.label} a11y={`${chip.label}, ${t('history.removeFilter')}`} selected icon={X} onPress={() => { setFilterId(null); setShown(PAGE); }} />
              </View>
            ) : null}
            {queued.length ? (
              <View className="gap-2">
                <Label>{t('tl.waiting')}</Label>
                {queued.map((m, i) => {
                  const v = m.state.variables!;
                  const failed = m.state.status === 'error';
                  // Same words as a saved row (job names, date, reading, amount) so the user knows what is waiting (BUG-039).
                  const title = 'title' in v ? v.title : label.title({ jobs: v.jobs.map((j, k) => ({ job_type_id: j.job_type_id ?? null, custom_name: j.custom_name ?? null, sort: k })) }) || t('tl.visit');
                  const cost = 'cost' in v ? v.cost : v.jobs.reduce((a, j) => a + j.items.reduce((b, it) => b + (Number(it.total) || 0), 0), 0);
                  const date = 'serviceDate' in v ? v.serviceDate : v.visit_date;
                  const sub = [format(parseISO(date), 'd MMM', { locale }), v.odometer ? `${n(v.odometer)} ${unit}` : null, cost ? `${n(cost)} ${t('vehicles.currency')}` : null].filter(Boolean).join(' · ');
                  return (
                    <Row
                      key={i}
                      leading={failed ? <TriangleAlert size={22} color={c.danger} /> : <Clock size={22} color={c.muted} />}
                      title={title}
                      sub={failed ? t('tl.sendFailed') : sub}
                      below={failed ? (
                        <View className="flex-row gap-2">
                          <Chip label={t('tl.retry')} onPress={() => resend(m)} />
                          <Chip label={t('tl.discard')} onPress={() => qc.getMutationCache().remove(m)} />
                        </View>
                      ) : undefined}
                    />
                  );
                })}
              </View>
            ) : null}
            {groups.length === 0 && !queued.length && logs.isSuccess ? (
              <EmptyState icon={SearchX} title={t('history.emptyCategory')} action={t('history.clearFilter')} onAction={() => { setFilterId(null); setKind('all'); }} />
            ) : null}
            {groups.map((g) => (
              <View key={g.month} className="gap-2">
                <Label>{g.month}</Label>
                {g.items.map((e) => {
                  if (e.type === 'reading')
                    return <Row key={`r${e.item.id}`} leading={<Gauge size={22} color={c.muted} />} title={t('history.rowNoCost', { reading: n(e.item.reading) })} sub={t('history.odometerUpdated')} />;
                  if (e.type === 'cost') {
                    const x = e.item;
                    const sub = tree.find((y) => y.expense_code === x.category);
                    return (
                      <Row
                        key={`c${x.id}`}
                        leading={<PartArt nameEn={sub?.name_en} size={50} />}
                        title={sub ? name(sub) : t(`expenses.chip.${x.category}`)}
                        sub={[`${n(x.amount)} ${t('expenses.currency')}`, x.description, x.liters != null ? t('history.liters', { n: n(x.liters) }) : null, perFill(x.id)].filter(Boolean).join(' · ')}
                        // Q171: a cost opens the expense sheet (delete is inside it); a visit's or old log's cost opens that record.
                        onPress={() => router.push(x.visit_id ? { pathname: '/visit/[id]', params: { id: x.visit_id } } : x.from_log && x.log_id ? { pathname: '/log/[id]', params: { id: x.log_id } } : { pathname: '/capture', params: { expenseId: x.id } })}
                      />
                    );
                  }
                  const l = e.item;
                  const cost = visitTotals(l).total;
                  const flag = l.needs_review ? t('history.needsReview') : corrected.includes(l.id) ? t('history.corrected') : null;
                  return (
                    <Row
                      key={l.id}
                      leading={<PartArt nameEn={label.art(l)} size={50} />}
                      title={label.title(l)}
                      sub={[format(parseISO(l.visit_date), 'd MMM', { locale }), l.odometer != null ? `${n(l.odometer)} ${unit}` : null, cost ? `${n(cost)} ${t('vehicles.currency')}` : null].filter(Boolean).join(' · ')}
                      below={<View className="flex-row items-center gap-2"><Trust kind={trustOf(l)} />{flag ? <Text variant="caption" className={l.needs_review ? 'text-soon' : 'text-teal'} style={{ fontSize: 11.5 }}>{flag}</Text> : null}</View>}
                      onPress={() => router.push({ pathname: '/visit/[id]', params: { id: l.id } })}
                    />
                  );
                })}
              </View>
            ))}
            {entries.length > shown ? <Button title={t('history.more')} variant="secondary" onPress={() => setShown((k) => k + PAGE)} /> : null}
          </>
        )}
      </ScrollView>
      {tab ? null : (
        <FooterBar inset={false}>
          <Button title={t(empty ? 'history.emptyCta' : 'history.add')} onPress={() => openCapture({ vehicleId })} />
        </FooterBar>
      )}
      {vehicleId ? <ItemSheet part={item} vehicleId={vehicleId} unit={unit} perDay={perDay} onClose={() => setItem(null)} /> : null}
    </SafeAreaView>
  );
}
