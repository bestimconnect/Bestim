import { differenceInCalendarDays, parseISO } from 'date-fns';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Car, Droplets, Gauge, Mic, Wrench } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { FlatList, I18nManager, ScrollView, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useTabBarSpace } from '@/components/TabBar';
import { useRefresh } from '@/components/Refresh';
import { ErrorState, useShowSavedAction } from '@/components/ErrorState';
import { PartArt } from '@/components/PartArt';
import { OfflineHome } from '@/components/OfflineHome';
import { usePlanTour } from '@/components/PlanStrip';
import { VoiceQueueCard } from '@/components/VoiceQueueCard';
import { useSession } from '@/lib/session';
import { BellButton, Button, Card, Chip, PressableScale, Rise, Text } from '@/components/ui';
import { CarPhoto } from '@/components/CarPhoto';
import { CarPill } from '@/components/CarPill';
import { AlertRow, AllClear } from '@/components/home/Alerts';
import { Num, Ticks } from '@/components/home/Num';
import { MenuButton } from '@/components/TabHeader';
import { useTourTarget } from '@/lib/tour';
import { openDetails } from '@/lib/carFlight';
import { useFirstRun } from '@/lib/firstRun';
import { hasReading, openCapture, openManual } from '@/lib/reading';
import { lifeFraction } from '@/lib/parts';
import { nextService } from '@/lib/odometerFacts';
import { needsAttention, useCurrentVehicle, useCarParts, useVehicles, type Part, type Vehicle } from '@/lib/queries';
import { EASE_OUT, POP } from '@/lib/motion';
import { useOnline, useShowSaved } from '@/lib/online';
import { useColors } from '@/lib/theme';
import { useSettings } from '@/stores/settingsStore';

// Catalog jobs (seed: v2_seed_job_types) the empty card's chips open.
const CHIP_JOBS = { oil: '92337f3d-989d-4037-2af4-985578ee7aab', brakes: '9884cfe4-b610-a84a-52fb-9a8394780bb0' } as const;
const partName = (lang: string, p: Part) => (lang === 'ar' ? p.name_ar : p.name_en);
const fmt = (n: number) => Math.max(0, Math.round(n)).toLocaleString('en-US');

/** Small label row of a tile: icon + words in muted ink. */
function TileHead({ icon: Icon, label }: { icon: typeof Gauge; label: string }) {
  const c = useColors();
  return (
    <View className="flex-row items-center gap-2">
      <Icon size={16} color={c.muted} />
      <Text variant="caption" numberOfLines={2} className="shrink text-muted">{label}</Text>
    </View>
  );
}

// Flow 3, Home: grey canvas, the car as the hero, the odometer, two tiles, what is coming up. Flow 7 (empty) and 8 (all clear) are states of the same page.
function Today({ vehicle }: { vehicle: Vehicle }) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const refresh = useRefresh(insets.top, c.muted);
  const { started, empty } = useFirstRun();
  const me = useSession()?.user.id;
  usePlanTour(started && vehicle.user_id === me); // R4-B-08: a family car already has records; a driver was shown Plans
  const odometerTarget = useTourTarget('odometer');
  const priorityTarget = useTourTarget('priority');
  const space = useTabBarSpace();
  const vehicles = useVehicles().data ?? [];
  const setCurrent = useSettings((s) => s.setCurrentVehicle);
  const { parts, isPending: partsLoading } = useCarParts(vehicle);
  const days = vehicle.odometer_updated_at ? differenceInCalendarDays(new Date(), parseISO(vehicle.odometer_updated_at)) : 0;
  const urgent = needsAttention(parts).slice(0, 3);
  const unit = t(`home.${vehicle.odometer_unit}`);
  const partUnit = t(`vehicles.unit.${vehicle.odometer_unit}`);

  // Tiles: the service that comes first (km or days), and the oil's life (when the car has an oil record).
  const live = parts.filter((p) => !p.snoozedUntil);
  const soonest = nextService(live);
  const nextKm = soonest && 'km' in soonest ? soonest.km : null;
  const nextDays = soonest && 'days' in soonest ? soonest.days : null;
  const nextSoon = (nextKm != null && nextKm <= 1000) || (nextDays != null && nextDays <= 30);
  const oil = parts.find((p) => p.jobTypeId === CHIP_JOBS.oil); // engine oil by its job id: gearbox or differential oil isn't the oil's life (BUG-041)
  const oilLife = oil ? (oil.status.state === 'overdue' ? 0 : 1 - lifeFraction(oil.status, oil.intervalKm).used) : null;
  const oilColor = !oil ? c.tick : oil.status.state === 'overdue' ? c.late : oil.status.state === 'soon' ? c.soon : c.ok;
  const next = [...live].sort((a, b) => (a.status.remainingKm ?? Infinity) - (b.status.remainingKm ?? Infinity))[0];

  // Swipe between vehicles (decisions Q56): one page per vehicle; the page it settles on becomes the current vehicle.
  const { width } = useWindowDimensions();
  const pager = useRef<FlatList<Vehicle>>(null);
  const placed = useRef(false);
  const index = Math.max(0, vehicles.findIndex((v) => v.id === vehicle.id));
  const page = useRef(index); // the page on screen; differs from `index` only when the sheet switched the vehicle
  useEffect(() => {
    if (page.current === index) return;
    page.current = index;
    pager.current?.scrollToIndex({ index, animated: true });
  }, [index]);
  const onSettle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // iOS reports x from the physical left, while an RTL list starts at the right.
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const x = I18nManager.isRTL ? contentSize.width - layoutMeasurement.width - contentOffset.x : contentOffset.x;
    const i = Math.round(x / width);
    if (i === page.current || !vehicles[i]) return;
    page.current = i;
    Haptics.selectionAsync();
    setCurrent(vehicles[i].id);
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} refreshControl={refresh} className="flex-1 bg-paper" contentContainerClassName="grow" contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: space }}>
      <View className="gap-4">
        <View className="flex-row items-center gap-3 px-5">
          <MenuButton />
          <CarPill />
          <View className="flex-1" />
          <BellButton tone="paper" />
        </View>

        {/* The car is the hero, straight on the canvas. */}
        <View>
          <FlatList
            ref={pager}
            horizontal
            pagingEnabled
            data={vehicles}
            keyExtractor={(v) => v.id}
            scrollEnabled={vehicles.length > 1}
            showsHorizontalScrollIndicator={false}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            initialScrollIndex={index}
            onContentSizeChange={() => {
              if (placed.current) return;
              placed.current = true;
              pager.current?.scrollToIndex({ index: page.current, animated: false });
            }}
            onMomentumScrollEnd={onSettle}
            renderItem={({ item }) => (
              <View style={{ width, height: 170 }} className="items-center justify-center">
                <CarPhoto vehicle={item} width={Math.min(width - 24, 340)} height={160} slot="home" onPress={() => openDetails(item, 'home')} />
              </View>
            )}
          />
          {vehicles.length > 1 ? (
            <View className="mt-1 flex-row justify-center gap-1.5">
              {vehicles.map((v) => (
                <Animated.View
                  key={v.id}
                  className={`h-1.5 rounded-full ${v.id === vehicle.id ? 'bg-ink' : 'bg-tick'}`}
                  style={{ width: v.id === vehicle.id ? 16 : 6, transitionProperty: ['width'], transitionDuration: '220ms', transitionTimingFunction: EASE_OUT }}
                />
              ))}
            </View>
          ) : null}
        </View>

        <View className="gap-3 px-5">
          {/* Bento (design flow 3): two small tiles stacked, the oil's life as one tall tile beside them. Tapping the odometer updates it. */}
          <View className="flex-row gap-3">
            <View className="flex-1 gap-3">
              {parts.length ? (
                <Card tone={nextSoon ? 'amber' : 'white'} className="flex-1 justify-between gap-3 px-4 py-4">
                  <TileHead icon={Wrench} label={t('home.nextService')} />
                  <View className="flex-row flex-wrap items-baseline gap-x-1.5">
                    {nextKm != null && nextKm < 0 ? <Text variant="label" className="text-late">{t('tl.overdue')}</Text> : null}
                    {nextDays != null ? (
                      <Text variant="title" className={nextDays < 0 ? 'text-late' : undefined}>{nextDays < 0 ? t('tl.late', { count: -nextDays }) : t('tl.inDays', { count: nextDays })}</Text>
                    ) : (
                      <Num value={nextKm != null ? fmt(Math.abs(nextKm)) : '—'} unit={nextKm != null ? partUnit : undefined} size={34} />
                    )}
                  </View>
                </Card>
              ) : null}
              {/* No flex-1 wrapper or per-car remount here: on Android the re-keyed entering animation left this tile at 0 height
                  under the "no records" card after the current car changed (BUG-005). */}
              <View ref={odometerTarget} collapsable={false}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={t(hasReading(vehicle) ? 'home.updateOdometer' : 'reading.card.cta')}
                  onPress={() => router.push({ pathname: '/update-odometer', params: { vehicleId: vehicle.id } })}>
                  <Card className="gap-3 px-4 py-4">
                    <TileHead icon={Gauge} label={t(hasReading(vehicle) ? 'home.lastReadingLabel' : 'home.odometer')} />
                    {hasReading(vehicle) ? (
                      <View className="flex-row flex-wrap items-baseline gap-x-2">
                        <Num value={vehicle.current_odometer.toLocaleString('en-US')} unit={unit} size={34} />
                        <Text variant="caption" className="text-muted">{days > 0 ? t('home.lastReading', { count: days }) : t('home.lastReadingToday')}</Text>
                      </View>
                    ) : <Text variant="label">{t('reading.card.cta')}</Text>}
                  </Card>
                </PressableScale>
              </View>
            </View>
            {parts.length ? (
              <Card tone={!oil ? 'white' : oil.status.state === 'overdue' ? 'blush' : oil.status.state === 'soon' ? 'amber' : 'mint'} className="flex-1 justify-between gap-3 px-4 py-4">
                <TileHead icon={Droplets} label={t('home.oilLife')} />
                <View className="items-center gap-2">
                  {oil ? <PartArt nameEn={oil.art} size={64} state={oil.status.state === 'overdue' ? 'late' : oil.status.state === 'soon' ? 'soon' : 'ok'} /> : null}
                  <Num value={oilLife != null ? String(Math.round(oilLife * 100)) : '—'} unit={oilLife != null ? '%' : undefined} size={40} />
                </View>
                <Ticks on={oilLife != null ? Math.round(oilLife * 12) : 0} color={oilColor} height={20} />
              </Card>
            ) : null}
          </View>

          <VoiceQueueCard vehicleId={vehicle.id} />

          <View ref={priorityTarget} collapsable={false} className="gap-2">
            {urgent.length || (!partsLoading && parts.length) ? (
              <View className="flex-row items-center justify-between px-1 pt-2">
                <Text variant="caption" className="text-muted">{t('home.alerts')}</Text>
                <PressableScale accessibilityRole="button" onPress={() => router.navigate({ pathname: '/timeline', params: { seg: 'up' } })} className="-my-3.5 -me-3 min-h-12 justify-center px-3">
                  <Text variant="caption">{t('home.viewAll')}</Text>
                </PressableScale>
              </View>
            ) : null}
            <Rise key={vehicle.id}>
              {/* Visits still loading with nothing tracked: wait, so a car with records never flashes "no records" (BUG-008). */}
              {partsLoading || (!parts.length && !started && !empty) ? (
                <Card className="min-h-[72px] flex-row items-center gap-3 p-3.5">
                  <View className="flex-1 flex-row items-center gap-3" accessibilityLabel={t('home.loading')}>
                    <View className="h-[50px] w-[50px] rounded-full bg-paper" />
                    <View className="flex-1 gap-1.5">
                      <View className="h-3.5 w-3/5 rounded-full bg-paper" />
                      <View className="h-3 w-2/5 rounded-full bg-paper" />
                    </View>
                  </View>
                </Card>
              ) : urgent.length ? (
                <View className="gap-2">
                  {urgent.map((p) => <AlertRow key={p.id} part={p} vehicle={vehicle} name={partName(i18n.language, p)} />)}
                </View>
              ) : parts.length || started ? (
                // BUG-008: records but nothing tracked (a custom or untracked job) is "all clear", not "no records yet".
                <AllClear next={next} vehicle={vehicle} name={next ? partName(i18n.language, next) : ''} />
              ) : (
                // Flow 7 (Q168): nothing logged yet. The mic starts voice; each chip opens the form on that job (fuel: the expense sheet).
                <Card className="items-center gap-1 px-5 py-6">
                  <PressableScale accessibilityRole="button" accessibilityLabel={t('tabs.voice')} onPress={() => openCapture({ vehicleId: vehicle.id })} className="h-[60px] w-[60px] items-center justify-center rounded-full bg-lime">
                    <Mic size={26} color="#171B19" />
                  </PressableScale>
                  <Text variant="heading" className="mt-3 text-center">{t('home.noRecords.title')}</Text>
                  <Text variant="caption" className="text-center text-muted">{t('home.noRecords.body')}</Text>
                  <View className="mt-3 flex-row gap-2">
                    {(['oil', 'fuel', 'brakes'] as const).map((k) => (
                      <Chip
                        key={k}
                        label={t(`home.noRecords.${k}`)}
                        onPress={() => (k === 'fuel' ? router.push({ pathname: '/capture', params: { cat: 'fuel', vehicleId: vehicle.id } }) : openManual({ vehicleId: vehicle.id, jobId: CHIP_JOBS[k] }))}
                      />
                    ))}
                  </View>
                </Card>
              )}
            </Rise>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

// Home with no car yet.
function Empty() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const refresh = useRefresh(insets.top, c.muted);
  const space = useTabBarSpace();
  const { t } = useTranslation();
  return (
    <ScrollView showsVerticalScrollIndicator={false} refreshControl={refresh} className="flex-1 bg-paper" contentContainerClassName="grow gap-4 px-5" contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: space }}>
      <View className="flex-row items-center gap-3">
        <MenuButton />
        <View className="flex-1" />
        <BellButton tone="paper" />
      </View>
      <Animated.View entering={POP} className="mt-6 h-[150px] w-[150px] items-center justify-center self-center rounded-full bg-white">
        <View className="h-[100px] w-[100px] items-center justify-center rounded-full bg-lime">
          <Car size={48} color="#171B19" />
        </View>
      </Animated.View>
      <Rise index={1}><Text variant="title" className="text-center">{t('home.empty.heading')}</Text></Rise>
      <Rise index={2}><Text variant="body" className="text-center text-muted">{t('home.empty.body')}</Text></Rise>
      <Button title={t('home.empty.cta')} onPress={() => router.push({ pathname: '/add-vehicle', params: { mode: 'extra' } })} />
    </ScrollView>
  );
}

/** Home while the first answer is on its way: the same shapes as Today, soft and empty. */
function Skeleton() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const space = useTabBarSpace();
  return (
    <View className="flex-1 gap-4 bg-paper px-5" style={{ paddingTop: insets.top + 8, paddingBottom: space }} accessibilityLabel={t('home.loading')}>
      <View className="flex-row items-center gap-3">
        <View className="h-11 w-11 rounded-full bg-white" />
        <View className="h-11 w-40 rounded-full bg-white" />
      </View>
      <View className="h-[160px] w-4/5 self-center rounded-[24px] bg-white" />
      <Card className="h-[88px]">{null}</Card>
      <View className="flex-row gap-3">
        <Card className="h-[110px] flex-1">{null}</Card>
        <Card className="h-[110px] flex-1">{null}</Card>
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const { vehicle, isPending, isError, data, dataUpdatedAt, refetch, isRefetching } = useCurrentVehicle();
  const online = useOnline();
  const showSaved = useShowSaved((s) => s.since);
  const onShowSaved = useShowSavedAction();
  useEffect(() => {
    if (showSaved && online && dataUpdatedAt > showSaved) useShowSaved.getState().set(null); // Q46: cleared by the next successful fetch
  }, [showSaved, dataUpdatedAt, online]);
  if (isError && !data) return <ErrorState onRetry={refetch} retrying={isRefetching} onShowSaved={onShowSaved} />;
  if (isPending && !online && !data) return <ErrorState onRetry={refetch} retrying={isRefetching} />; // offline + nothing saved: the query is paused, not failed
  if (isPending) return <Skeleton />;
  if (vehicle && (!online || showSaved != null)) return <OfflineHome vehicle={vehicle} />; // Q45 / Q46
  return vehicle ? <Today vehicle={vehicle} /> : <Empty />;
}
