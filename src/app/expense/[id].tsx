import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { LoadingState } from '@/components/EmptyState';
import { DeadEnd } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { PartArt } from '@/components/PartArt';
import { Receipt } from '@/components/receipt/Receipt';
import { ReceiptPhotos } from '@/components/receipt/Photos';
import { Button, Card, Text } from '@/components/ui';
import { partArt } from '@/lib/partArt';
import { useExpense, useExpenses, useRecordCategories, useVehicle, vehicleName } from '@/lib/queries';
import { removeRecord } from '@/lib/removeRecord';
import { useIsOwner } from '@/lib/session';
import { sheet } from '@/lib/sheet';
import { supabase } from '@/lib/supabase';

// A plain expense (no visit) as a receipt (Phase 6B "Opening an old record" d3): category, fuel litres and price, date,
// odometer, one line, total; Edit opens the expense sheet, Delete has Undo. ?stamp=1 (right after saving): the stamp,
// then this month's spend on that category and تمام, which goes home.
const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });

export default function ExpenseScreen() {
  const { t, i18n } = useTranslation();
  const arabic = i18n.language === 'ar';
  const p = useLocalSearchParams<{ id: string; stamp?: string }>();
  const stamp = p.stamp === '1';
  const qc = useQueryClient();
  const query = useExpense(p.id);
  const e = query.data;
  const mine = useIsOwner(e); // R4-B-05
  const { vehicle } = useVehicle(e?.vehicle_id);
  const tree = useRecordCategories().data ?? [];
  const all = useExpenses().data ?? [];
  // The receipt photo (a path in the receipts bucket), as on a visit (BUG-050). 'log-receipt' isn't kept on the phone: the link expires.
  const photo = useQuery({
    queryKey: ['log-receipt', e?.receipt_url],
    enabled: !!e?.receipt_url,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('receipts').createSignedUrl(e!.receipt_url!, 3600);
      if (error) throw error;
      return data.signedUrl;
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

  if (query.isPending) return <LoadingState />;
  if (!e) return <DeadEnd />; // a link to a missing or deleted expense (BUG-057)
  const sub = tree.find((x) => x.expense_code === e.category);
  const name = sub ? (arabic ? sub.name_ar : sub.name_en) : t(`expenses.chip.${e.category}`);
  const amount = Number(e.amount);
  const liters = Number(e.liters) || 0;
  const unit = t(`vehicles.unit.${(vehicle?.odometer_unit ?? 'km') as 'km'}`);
  const month = format(new Date(), 'yyyy-MM');
  const spent = all.filter((x) => x.vehicle_id === e.vehicle_id && x.category === e.category && x.expense_date.startsWith(month)).reduce((s, x) => s + Number(x.amount), 0);
  const remove = () => {
    router.back();
    removeRecord(qc, 'expenses', e.id); // "Deleted · Undo"
  };

  // R3-016: an expense cannot be restored after the short Undo (it is not in Recently deleted), so ask first, like a visit.
  const confirm = () =>
    sheet(t('recordView.deleteExpenseTitle'), t('recordView.deleteExpenseBody'), [
      { text: t('account.cancel'), style: 'cancel' },
      { text: t('recordView.delete'), style: 'destructive', onPress: remove },
    ]);

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      {stamp ? <Stack.Screen options={{ gestureEnabled: false }} /> : null}
      <PageHeader title={t('recordView.expenseTitle')} onBack={stamp ? done : undefined} />
      <ScrollView className="flex-1" contentContainerClassName="gap-3 px-6 pb-6 pt-2" showsVerticalScrollIndicator={false}>
        <Receipt
          stamp={stamp}
          title={name}
          subtitle={liters > 0 ? t('recordView.fuelSub', { liters: n(liters), price: n(amount / liters) }) : undefined}
          refNo={e.vehicles ? vehicleName(e.vehicles) : undefined}
          meta={[
            { label: t('services.date'), value: format(parseISO(e.expense_date), 'd MMMM yyyy', { locale: arabic ? ar : enUS }) },
            ...(e.odometer_reading != null ? [{ label: t('services.odometer'), value: `${n(e.odometer_reading)} ${unit}`, ltr: true }] : []),
          ]}
          lines={[{ key: e.id, art: partArt(sub?.name_en ?? t(`expenses.chip.${e.category}`, { lng: 'en' })), name: e.description || name, amount }]}
          total={amount}
          photo={photo.data ? <ReceiptPhotos uris={[photo.data]} /> : undefined}
        />
        {stamp ? (
          <Animated.View entering={FadeInDown.delay(1700)} className="gap-3">
            {spent > 0 ? (
              <Card className="flex-row items-center gap-3 p-4">
                <PartArt nameEn={sub?.name_en ?? t(`expenses.chip.${e.category}`, { lng: 'en' })} size={46} />
                <Text variant="label" className="flex-1">{t('recordView.monthSpent', { amount: n(spent), category: name })}</Text>
              </Card>
            ) : null}
            <Button title={t('recordView.done')} onPress={done} />
          </Animated.View>
        ) : mine ? (
          <View className="gap-3">
            <Button title={t('recordView.edit')} variant="secondary" onPress={() => router.push({ pathname: '/capture', params: { expenseId: e.id, fromPage: '1' } })} />
            <Button title={t('recordView.delete')} variant="danger" onPress={confirm} />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
