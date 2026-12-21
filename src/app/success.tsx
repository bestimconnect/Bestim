import { addMonths, format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { PartArt } from '@/components/PartArt';
import { Receipt } from '@/components/receipt/Receipt';
import { Button, Card, FooterBar, Rise, Text } from '@/components/ui';
import { openCapture } from '@/lib/reading';
import { POP } from '@/lib/motion';
import { partArt } from '@/lib/partArt';
import { useCarPart, useProfile, useVehicle, vehicleName } from '@/lib/queries';

type Params = {
  kind?: 'log' | 'batch' | 'odometer'; // batch = several records from one voice recording (Q67)
  count?: string; // batch: how many were saved
  vehicleId?: string;
  trackedId?: string; // the part the record did
  odo?: string; // odometer of the saved log
  km?: string; // its interval in km
  months?: string; // its interval in months
  date?: string; // its service date (YYYY-MM-DD)
  offline?: string;
  review?: string;
  nophoto?: string;
  queued?: string; // a voice recording kept for later (Q93)
  odos?: string; // voice: JSON of the readings saved ({ car, reading }): shown on their own, never as receipt lines
  lines?: string; // batch: JSON of the saved records ({ name, amount, art, sub }), shown as the printed receipt (UX-6B-2)
};
type Line = { name: string; amount?: number | null; art?: string | null; sub?: string };
const parse = (json?: string): Line[] | null => {
  try {
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
};

// Log saved, v2 (design-v2 flow 4 #5): a lime check, the title, and the next date card with the part picture.
export default function Success() {
  const { t, i18n } = useTranslation();
  const p = useLocalSearchParams<Params>();
  const { vehicle } = useVehicle(p.vehicleId);
  const service = useCarPart(vehicle, { trackedId: p.trackedId }).part;
  const odos = (parse(p.odos) as unknown as { car: string; reading: number }[] | null) ?? [];
  const first = useProfile().data?.full_name?.trim().split(/\s+/)[0];

  // The one place with a celebration (decisions Q57): the badge pops, the lines rise, one success vibration.
  const lines = parse(p.lines);
  const receipt = !!lines?.length;
  useEffect(() => {
    if (!receipt) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); // the receipt buzzes when its stamp lands
  }, [receipt]);

  const home = () => {
    router.dismissAll();
    router.dismissTo('/');
  };
  const batch = p.kind === 'batch';
  const offline = p.offline === '1';

  // Q40: "Your next date" row, from the interval the log was saved with.
  const km = p.km ? Number(p.km) : null;
  const months = p.months ? Number(p.months) : null;
  const unit = t(`home.${vehicle?.odometer_unit ?? 'km'}`);
  const n = (v: number) => v.toLocaleString('en-US');
  let next: string | null = null;
  if (!offline && p.date) {
    if (km != null && p.odo) next = t(months != null ? 'feedback.success.nextBoth' : 'feedback.success.nextKm', { km: n(Number(p.odo) + km), unit, m: months });
    else if (months != null)
      next = t('feedback.success.nextDate', { date: format(addMonths(parseISO(p.date), months), 'd MMMM yyyy', { locale: i18n.language === 'ar' ? ar : enUS }) });
  }

  const body = batch
      ? t(p.count === '1' ? 'capture.batch.successOne' : 'capture.batch.successMany', { count: Number(p.count) }) +
        (p.review === '1' ? ` ${t('capture.batch.successReview')}` : '')
    : p.queued === '1'
      ? t('voiceQueue.savedBody')
    : offline
      ? t('feedback.success.offlineBody') + (p.nophoto === '1' ? ` ${t('feedback.success.noPhoto')}` : '')
      : p.review === '1'
        ? t('feedback.success.reviewBody')
        : t(next ? 'feedback.success.logBody' : 'feedback.success.logBodyPlain');

  const another = () => openCapture({ vehicleId: p.vehicleId });
  const locale = i18n.language === 'ar' ? ar : enUS;
  const amounts = (lines ?? []).map((l) => l.amount).filter((x): x is number => x != null);
  const nextCard = next ? (
    <Card
      className="flex-row items-center gap-3 p-4"
      onPress={() => p.vehicleId && p.trackedId && router.push({ pathname: '/part', params: { vehicleId: p.vehicleId, trackedId: p.trackedId } })}>
      <View className="flex-1 gap-1">
        <Text variant="label" className="text-[15px]">{t('feedback.success.nextTitle')}</Text>
        <Text variant="caption" className="text-muted">{next}</Text>
      </View>
      <PartArt nameEn={service?.art} size={46} />
    </Card>
  ) : null;

  // Item 6: readings only. No receipt, no stamp, no money: the new number, the car, one way out.
  if (p.kind === 'odometer')
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
        <Stack.Screen options={{ gestureEnabled: false }} />
        <View className="flex-1 justify-center gap-4 px-5">
          <Animated.View entering={POP} className="h-24 w-24 items-center justify-center self-center rounded-full bg-lime">
            <Check size={44} color="#171B19" strokeWidth={2.4} />
          </Animated.View>
          <Text variant="title" className="text-center">{t('odometer.saved')}</Text>
          {odos.map((o) => (
            <Card key={o.car + o.reading} className="items-center gap-1 p-4">
              {odos.length > 1 && o.car ? <Text variant="caption" className="text-muted">{o.car}</Text> : null}
              <Text variant="title" style={{ fontVariant: ['tabular-nums'], writingDirection: 'ltr' }}>{n(o.reading)} {unit}</Text>
            </Card>
          ))}
        </View>
        <FooterBar inset={false}>
          <Button title={t('expenseFlow.ok')} onPress={home} />
        </FooterBar>
      </SafeAreaView>
    );

  // Voice batch (record-flow v3): the printed receipt and its "تم" stamp; what else there is fades in after the stamp.
  if (receipt)
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
        <Stack.Screen options={{ gestureEnabled: false }} />
        <ScrollView showsVerticalScrollIndicator={false} className="flex-1" contentContainerClassName="gap-4 px-5 pb-4 pt-6">
          <Receipt
            title={t('expenseFlow.voiceTitle')}
            refNo={vehicle ? vehicleName(vehicle) : undefined}
            meta={p.date ? [{ label: t('expenses.date'), value: format(parseISO(p.date), 'd MMMM yyyy', { locale }) }] : []}
            lines={(lines ?? []).map((l, i) => ({ key: String(i), name: l.name, sub: l.sub, amount: l.amount, art: l.art ? partArt(l.art) : undefined }))}
            total={amounts.length ? amounts.reduce((a, b) => a + b, 0) : null}
            stamp
          />
          <Animated.View entering={FadeInDown.delay(1700)} className="gap-4">
            {odos.map((o) => <Text key={o.car + o.reading} variant="label" className="text-center">{t('capture.batch.odoUpdated', { value: n(o.reading), unit })}{odos.length > 1 && o.car ? ` · ${o.car}` : ''}</Text>)}
            <Text variant="caption" className="text-center text-muted">{body}</Text>
            {nextCard}
          </Animated.View>
        </ScrollView>
        <FooterBar inset={false}>
          <Button title={t('expenseFlow.ok')} onPress={home} />
          <Button title={t('feedback.success.another')} variant="ghost" onPress={another} />
        </FooterBar>
      </SafeAreaView>
    );

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View className="flex-1 justify-center gap-4 px-5">
        <Animated.View entering={POP} className="h-24 w-24 items-center justify-center self-center rounded-full bg-lime">
          <Check size={44} color="#171B19" strokeWidth={2.4} />
        </Animated.View>
        <Rise index={1}>
          <Text variant="title" className="text-center">
            {t(first ? 'feedback.success.logTitle' : 'feedback.success.logTitleNoName', { name: first })}
          </Text>
        </Rise>
        <Rise index={2}><Text variant="caption" className="text-center text-muted">{body}</Text></Rise>
        {nextCard ? <Rise index={3}>{nextCard}</Rise> : null}
      </View>
      <FooterBar inset={false}>
        <Button title={t('logv2.done')} onPress={home} />
        <Button title={t('feedback.success.another')} variant="ghost" onPress={another} />
      </FooterBar>
    </SafeAreaView>
  );
}
