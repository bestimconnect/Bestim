import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ar as arLocale, enUS } from 'date-fns/locale';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, UIManager, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { KeyboardDone } from '@/components/KeyboardDone';
import { AddExpense } from '@/components/money/AddExpense';
import { PartArt } from '@/components/PartArt';
import { toast } from '@/components/Toast';
import { Button, Card, Chip, Field, Note, PressableScale, Text, ToggleRow, useSheetBottom } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { useCurrentVehicle, useExpenses, useRecordCategories, useVehicle } from '@/lib/queries';
import { expenseChip, topChips } from '@/lib/quickAdd';
import { refreshRecords, removeRecord } from '@/lib/removeRecord';
import { num, numField } from '@/lib/numberInput';
import { useOnce } from '@/lib/useOnce';
import { pickOption, useAskBeforeLeaving, useEdited } from '@/lib/sheet';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/lib/theme';
import { useVoiceBatch } from '@/stores/voiceBatch';
import type { ExpenseCategory } from '@/lib/voiceRecords';

function IosDatePicker({ date, onChange, locale }: { date: string; onChange: (d: Date) => void; locale: string }) {
  const Picker = require('@react-native-community/datetimepicker').default;
  return <Picker value={new Date(`${date}T00:00:00`)} mode="date" display="inline" maximumDate={new Date()} locale={locale} onChange={(_: unknown, d?: Date) => d && onChange(d)} />;
}

// The running-cost sheet (docs/ux-mockup, state #fuel): fuel, wash and the other costs in one step. Service records are the
// one form (add-record.tsx, save_visit). Opened with ?expenseId it edits that cost; Delete has Undo.
// Opened with ?batch=<key> it edits one expense card of the voice review list (capture/review-all) and Save writes back to that list.
// Chips: a running cost is `x:<expense_code>` (fuel, wash …).
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString('en-CA'); // local date, never toISOString
};

function CaptureSheet() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const bottom = useSheetBottom();
  const queryClient = useQueryClient();
  const { vehicleId, expenseId, batch } = useLocalSearchParams<{ vehicleId?: string; expenseId?: string; batch?: string }>();
  const [card] = useState(() => useVoiceBatch.getState().records.find((r) => r.key === batch && r.kind === 'expense')); // maintenance cards open add-record; odometer cards are edited in the list
  const editing = !!(expenseId || card);
  const allSpent = useExpenses().data ?? [];
  const expense = allSpent.find((e) => e.id === expenseId);
  const current = useCurrentVehicle().vehicle;
  const picked = useVehicle(vehicleId ?? expense?.vehicle_id ?? card?.vehicleId).vehicle;
  const vehicle = picked ?? current;
  const tree = useRecordCategories().data ?? [];
  const costs = tree.filter((x) => x.expense_code);
  const spent = allSpent.filter((e) => e.vehicle_id === vehicle?.id);
  const ar = i18n.language === 'ar';
  const name = (x: { name_en: string; name_ar: string }) => (ar ? x.name_ar : x.name_en);

  const [chip, setChip] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(daysAgo(0));
  const [showPicker, setShowPicker] = useState(false);
  const [liters, setLiters] = useState('');
  const [fullTank, setFullTank] = useState(true); // consumption is measured between full tanks (Q91)
  const [more, setMore] = useState(false);
  const [odo, setOdo] = useState('');
  const [workshop, setWorkshop] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const once = useOnce();
  const [filled, setFilled] = useState(!editing); // edit mode: the form waits for the record

  const pass = useAskBeforeLeaving(useEdited([amount, liters, odo, workshop], filled)); // Q167, C#12, C#18
  const code = chip?.startsWith('x:') ? chip.slice(2) : null; // a running cost's expense code
  const fuel = chip === expenseChip('fuel');
  const cardChip = card?.kind === 'expense' && card.category ? expenseChip(card.category) : null;
  const label = (id: string) => {
    const x = costs.find((k) => expenseChip(k.expense_code!) === id);
    return x ? name(x) : '';
  };

  // The owner's most used costs first, then the catalog's. Only what exists in the catalog is offered.
  const known = new Set(costs.map((x) => expenseChip(x.expense_code!)));
  const chips = topChips(
    spent.filter((e) => known.has(expenseChip(e.category))),
    [...known],
  );
  if (chip && !chips.includes(chip) && label(chip)) chips.push(chip); // chosen from "More"

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (filled) return;
    const s = (n: number | null) => (n != null ? String(n) : '');
    if (expense) {
      setChip(expenseChip(expense.category));
      setAmount(String(expense.amount));
      setDate(expense.expense_date);
      setLiters(s(expense.liters));
      setFullTank(expense.full_tank ?? true);
      setOdo(s(expense.odometer_reading));
      setWorkshop(expense.description ?? '');
    } else if (card?.kind === 'expense') {
      setChip(cardChip);
      setAmount(s(card.amount));
      setDate(card.date ?? daysAgo(0));
      setLiters(s(card.liters));
      setOdo(s(card.odometer));
      setWorkshop(card.place);
    } else return;
    setMore(true);
    setFilled(true);
  }, [expense, card, cardChip, filled]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const choose = setChip;
  const openMore = () =>
    pickOption({
      title: t('capture.manual.serviceType'),
      allowCustom: false,
      options: costs.map((x) => ({ id: expenseChip(x.expense_code!), label: name(x), hint: t('capture.quick.runningCost'), also: ar ? x.name_en : x.name_ar })),
      onPick: ({ id }) => choose(id!),
    });

  // The phone's own date picker. A build without the native module (older dev build) falls back to the last-30-days list.
  // ponytail: the 30-day list stays only as that fallback; drop it once every build has the picker.
  const otherDay = () => {
    let picker: typeof import('@react-native-community/datetimepicker') | null = null;
    try {
      if (UIManager.hasViewManagerConfig?.('RNDateTimePicker') || Platform.OS === 'android') picker = require('@react-native-community/datetimepicker');
    } catch {}
    if (picker) {
      const value = new Date(`${date}T00:00:00`);
      const onChange = (_: unknown, d?: Date) => d && setDate(d.toLocaleDateString('en-CA'));
      if (Platform.OS === 'android') picker.DateTimePickerAndroid.open({ value, maximumDate: new Date(), onChange });
      else setShowPicker(!showPicker);
      return;
    }
    pickOption({
      title: t('expenses.date'),
      allowCustom: false,
      options: Array.from({ length: 30 }, (_, i) => {
        const d = daysAgo(i);
        return { id: d, label: format(new Date(`${d}T00:00:00`), 'EEEE d MMMM', { locale: ar ? arLocale : enUS }) };
      }),
      onPick: ({ id }) => setDate(id!),
    });
  };

  const leave = () => {
    pass();
    router.back();
  };
  const refresh = () => refreshRecords(queryClient);
  const undoToast = (undo: () => PromiseLike<unknown> | void) =>
    toast(t('capture.quick.saved'), {
      label: t('capture.quick.undo'),
      // ponytail: a real delete; stage 2 replaces this with soft delete.
      onPress: async () => {
        await undo();
        refresh();
      },
    });

  const remove = () => {
    leave();
    removeRecord(queryClient, 'expenses', expenseId!);
  };

  const submit = async () => {
    setError(null);
    if (!vehicle || !code) return;
    const l = fuel && num(liters) > 0 ? num(liters) : null;
    const reading = fuel && odo.trim() && Number(odo) >= 0 ? Math.round(Number(odo)) : null;
    if (batch) {
      pass();
      useVoiceBatch.getState().update(batch, { category: code as ExpenseCategory, amount: num(amount), date, place: workshop.trim(), liters: l, odometer: reading, error: undefined });
      return router.back();
    }
    setBusy(true);
    const row = {
      category: code,
      amount: num(amount),
      expense_date: date,
      description: workshop.trim() || null,
      liters: l,
      odometer_reading: reading,
      full_tank: fuel ? fullTank : true,
    };
    const { data, error } = await (expenseId
      ? supabase.from('expenses').update(row).eq('id', expenseId)
      : supabase.from('expenses').insert({ vehicle_id: vehicle.id, ...row })
    ).select('id').single();
    setBusy(false);
    if (error) return setError(errorText(error));
    refresh();
    leave();
    if (expenseId) return toast(t('capture.quick.saved'));
    undoToast(() => supabase.from('expenses').delete().eq('id', data.id));
  };

  // A record dated today can't carry a reading below the car's (older dates are history; an edit may fix the record that set the reading).
  const tooLow = !editing && date === daysAgo(0) && odo.trim() !== '' && fuel && Number(odo) < (vehicle?.current_odometer ?? 0);
  const valid = filled && !!vehicle && !!code && !tooLow && num(amount) > 0;
  const day = date === daysAgo(0) ? 'today' : date === daysAgo(1) ? 'yesterday' : 'other';

  const saveButton = (
    <Button title={t('capture.quick.save')} onPress={() => once(submit)} disabled={!valid} loading={busy} />
  );
  const MORE = '__more';
  const art = (id: string) => costs.find((k) => expenseChip(k.expense_code!) === id)?.name_en;
  const tiles = chips.slice(0, 5);
  if (chip && !tiles.includes(chip)) tiles[4] = chip; // chosen from "More"
  tiles.push(MORE);
  const form = (
    // A formSheet lays out one scroll view as its root; a header or footer beside it gets hidden under it.
    <ScrollView
      className="flex-1 bg-white"
      contentContainerClassName="gap-2.5 px-5 pt-3"
      contentContainerStyle={{ paddingBottom: bottom + 16 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <View className="h-1 w-[38px] self-center rounded-full bg-tick" />
      <View className="flex-row items-center justify-between">
        <Text variant="heading">{t(editing ? 'capture.quick.editTitle' : 'capture.newRecord')}</Text>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('capture.quick.close')} onPress={router.back} hitSlop={7} className="h-10 w-10 items-center justify-center rounded-full bg-paper">
          <X size={18} color={c.ink} />
        </PressableScale>
      </View>
      <View className="flex-row flex-wrap gap-[7px]">
        {tiles.map((id) => (
          <PressableScale key={id} accessibilityRole="button" accessibilityLabel={id === MORE ? t('capture.quick.more') : label(id)} accessibilityState={{ selected: chip === id }} onPress={id === MORE ? openMore : () => choose(id)} scale={0.97} className={`w-[31.5%] items-center rounded-[20px] pb-2 pt-1.5 ${chip === id ? 'bg-ink' : 'bg-paper'}`}>
            <PartArt nameEn={id === MORE ? undefined : art(id)} size={40} />
            <Text variant="caption" className={`text-[12.5px] ${chip === id ? 'text-paper' : 'text-ink'}`} numberOfLines={1}>{id === MORE ? t('capture.quick.more') : label(id)}</Text>
          </PressableScale>
        ))}
      </View>
        {chip ? (
          <>
            <Card className="gap-4 p-4">
              <View className="flex-row gap-4">
                <Field className="flex-1" label={t('expenses.amount')} {...numField(amount, setAmount, 'money')} returnKeyType="done" placeholder="0" autoFocus />
                {fuel ? <Field className="flex-1" label={t('expenses.liters')} {...numField(liters, setLiters, 'liters')} returnKeyType="done" placeholder={t('expenses.optional')} /> : null}
              </View>
              {fuel ? (
                <>
                  <ToggleRow value={fullTank} onChange={setFullTank} label={t('expenses.fullTank')} className="gap-3">
                    <View className="flex-1 gap-0.5">
                      <Text variant="label">{t('expenses.fullTank')}</Text>
                      <Text variant="caption" className="text-muted">{t('expenses.fullTankHint')}</Text>
                    </View>
                  </ToggleRow>
                  <Field label={t('expenses.reading')} {...numField(odo, setOdo)} returnKeyType="done" placeholder={t('expenses.optional')} error={tooLow ? t('errors.lowerReading') : undefined} />
                </>
              ) : null}
              <View className="gap-2">
                <Text variant="caption" className="text-muted">{t('expenses.date')}</Text>
                <View className="flex-row flex-wrap gap-2">
                  {(['today', 'yesterday', 'other'] as const).map((k) => (
                    <Chip
                      key={k}
                      selected={day === k}
                      onPress={() => (k === 'other' ? otherDay() : setDate(daysAgo(k === 'today' ? 0 : 1)))}
                      label={k === 'other' && day === 'other' ? format(new Date(`${date}T00:00:00`), 'd MMM', { locale: ar ? arLocale : enUS }) : t(`capture.quick.${k}`)}
                    />
                  ))}
                </View>
                {showPicker && Platform.OS === 'ios' ? <IosDatePicker date={date} onChange={(d) => setDate(d.toLocaleDateString('en-CA'))} locale={ar ? 'ar' : 'en'} /> : null}
              </View>
            </Card>
            <Card>
              <PressableScale accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} scale={0.99} className="min-h-[56px] flex-row items-center justify-between gap-3 px-4">
                <Text variant="label" className="shrink">{t('capture.quick.moreDetails')}</Text>
                <ChevronDown size={20} color={c.muted} style={{ transform: [{ rotate: more ? '180deg' : '0deg' }] }} />
              </PressableScale>
              {more ? (
                <View className="gap-4 px-4 pb-4 pt-1">
                  <Field
                    label={t('expenses.place')}
                    value={workshop}
                    onChangeText={setWorkshop}
                    placeholder={t('capture.manual.optional')}
                  />
                </View>
              ) : null}
            </Card>
          </>
        ) : null}
        {error ? <Note tone="warning" text={error} /> : null}
        {saveButton}
        {expenseId && filled ? (
          <Pressable accessibilityRole="button" onPress={remove} className="h-[48px] items-center justify-center">
            <Text variant="label" className="text-danger">{t('capture.quick.delete')}</Text>
          </Pressable>
        ) : null}
        <KeyboardDone />
    </ScrollView>
  );

  return form;
}

// ?mode=expense: the v2 "New expense" sheet (Money). Everything else is the full record sheet above.
export default function Capture() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  return mode === 'expense' ? <AddExpense /> : <CaptureSheet />;
}
