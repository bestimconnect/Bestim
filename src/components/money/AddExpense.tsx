import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ar as arLocale, enUS } from 'date-fns/locale';
import { router, useLocalSearchParams } from 'expo-router';
import { Calendar, Camera, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, TextInput, UIManager, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { KEYBOARD_DONE_ID, KeyboardDone } from '@/components/KeyboardDone';
import { toast } from '@/components/Toast';
import { Button, Field, Note, OptionPill, PressableScale, Text, ToggleRow, useSheetBottom } from '@/components/ui';
import { blockFeature, useEntitlements } from '@/lib/entitlements';
import { errorText } from '@/lib/errors';
import { pickPhoto } from '@/lib/photo';
import { num, numField } from '@/lib/numberInput';
import { useOnce } from '@/lib/useOnce';
import { useOnline } from '@/lib/online';
import { useCurrentVehicle, useExpenses, useVehicle } from '@/lib/queries';
import { refreshRecords, removeRecord } from '@/lib/removeRecord';
import { pickOption, useAskBeforeLeaving, useEdited } from '@/lib/sheet';
import { supabase } from '@/lib/supabase';
import { shadows, useColors } from '@/lib/theme';
import { useVoiceBatch } from '@/stores/voiceBatch';
import type { ExpenseCategory } from '@/lib/voiceRecords';

// The one expense sheet (Q171), at /capture: + › يدوي › بنزين أو مصروف تاني, the Expenses +, and tapping a cost (?expenseId, with Delete).
// ?batch=<key> edits one expense card of the voice review list (capture/review-all) and Save writes back to that list.
// A big amount, four category pills; fuel adds litres, "full tank" and the reading (other costs keep no reading); the day, the place, a receipt.
const CATS = ['fuel', 'maintenance', 'parts', 'other'];
function IosDatePicker({ date, onChange, locale }: { date: string; onChange: (d: Date) => void; locale: string }) {
  const Picker = require('@react-native-community/datetimepicker').default;
  return <Picker value={new Date(`${date}T00:00:00`)} mode="date" display="inline" maximumDate={new Date()} locale={locale} onChange={(_: unknown, d?: Date) => d && onChange(d)} />;
}

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString('en-CA'); // local date, never toISOString
};

export function AddExpense() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const bottom = useSheetBottom();
  const qc = useQueryClient();
  const { vehicleId, expenseId, batch } = useLocalSearchParams<{ vehicleId?: string; expenseId?: string; batch?: string }>();
  const [card] = useState(() => useVoiceBatch.getState().records.find((r) => r.key === batch && r.kind === 'expense'));
  const expense = (useExpenses().data ?? []).find((e) => e.id === expenseId);
  const current = useCurrentVehicle().vehicle;
  const vehicle = useVehicle(vehicleId ?? expense?.vehicle_id ?? card?.vehicleId).vehicle ?? current;
  const ent = useEntitlements().data;
  const online = useOnline();
  const editing = !!(expenseId || card);
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState('fuel');
  const [liters, setLiters] = useState('');
  const [fullTank, setFullTank] = useState(true); // consumption is measured between full tanks (Q91)
  const [odo, setOdo] = useState('');
  const [place, setPlace] = useState('');
  const [date, setDate] = useState(daysAgo(0));
  const [showPicker, setShowPicker] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filled, setFilled] = useState(!editing); // edit: the form waits for the saved cost
  const once = useOnce();
  const pass = useAskBeforeLeaving(useEdited([amount, liters, odo, place, photo], filled)); // Q167: only what was typed counts
  const [error, setError] = useState<string | null>(null);
  const arabic = i18n.language === 'ar';
  const locale = arabic ? arLocale : enUS;
  const fuel = cat === 'fuel';
  const reading = fuel && odo.trim() ? Math.round(num(odo)) : null;
  // A new cost dated today can't carry a reading below the car's (older dates are history; an edit may fix the record that set it).
  const tooLow = !editing && reading != null && date === daysAgo(0) && reading < (vehicle?.current_odometer ?? 0);
  const valid = filled && !!vehicle && num(amount) > 0 && !tooLow;
  const when = date === daysAgo(0) ? t('capture.quick.today') : date === daysAgo(1) ? t('capture.quick.yesterday') : format(new Date(`${date}T00:00:00`), 'd MMM', { locale });
  const cats = CATS.includes(cat) ? CATS : [...CATS, cat]; // an older cost (wash, insurance …) keeps its own category

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (filled) return;
    const s = (n: number | null | undefined) => (n != null ? String(n) : '');
    const x = expense
      ? { cat: expense.category, amount: expense.amount, date: expense.expense_date, liters: expense.liters, full: expense.full_tank, odo: expense.odometer_reading, place: expense.description }
      : card?.kind === 'expense'
        ? { cat: card.category, amount: card.amount, date: card.date, liters: card.liters, full: true, odo: card.odometer, place: card.place }
        : null;
    if (!x) return;
    setCat(x.cat ?? 'other');
    setAmount(s(x.amount));
    setDate(x.date ?? daysAgo(0));
    setLiters(s(x.liters));
    setFullTank(x.full ?? true);
    setOdo(s(x.odo));
    setPlace(x.place ?? '');
    setFilled(true);
  }, [expense, card, filled]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // The phone's own date picker (any past day). A build without the native module falls back to the last-30-days list.
  const pickDay = () => {
    let picker: typeof import('@react-native-community/datetimepicker') | null = null;
    try {
      if (UIManager.hasViewManagerConfig?.('RNDateTimePicker') || Platform.OS === 'android') picker = require('@react-native-community/datetimepicker');
    } catch {}
    if (picker) {
      const value = new Date(`${date}T00:00:00`);
      if (Platform.OS === 'android') picker.DateTimePickerAndroid.open({ value, maximumDate: new Date(), onChange: (_: unknown, d?: Date) => d && setDate(d.toLocaleDateString('en-CA')) });
      else setShowPicker(!showPicker);
      return;
    }
    pickOption({
      title: t('expenses.date'),
      allowCustom: false,
      options: Array.from({ length: 30 }, (_, i) => {
        const d = daysAgo(i);
        return { id: d, label: format(new Date(`${d}T00:00:00`), 'EEEE d MMMM', { locale }) };
      }),
      onPick: ({ id }) => setDate(id!),
    });
  };

  const attach = async () => {
    if (blockFeature(ent, 'receipt_photos')) return;
    const uri = await pickPhoto();
    if (uri) setPhoto(uri);
  };

  const leave = () => {
    pass();
    router.back();
  };

  const remove = () => {
    leave();
    removeRecord(qc, 'expenses', expenseId!); // "Deleted · Undo"
  };

  const save = async () => {
    if (!vehicle || !valid) return;
    const l = fuel && num(liters) > 0 ? num(liters) : null;
    if (card) {
      pass();
      useVoiceBatch.getState().update(card.key, { category: cat as ExpenseCategory, amount: num(amount), date, place: place.trim(), liters: l, odometer: reading, error: undefined });
      return router.back();
    }
    setBusy(true);
    setError(null);
    try {
      let receipt: string | null = null;
      if (photo && online) {
        const userId = (await supabase.auth.getSession()).data.session?.user.id;
        if (userId) {
          const path = `${userId}/${Date.now()}.jpg`;
          const up = await supabase.storage.from('receipts').upload(path, await (await fetch(photo)).arrayBuffer(), { contentType: 'image/jpeg' });
          if (up.error) throw up.error;
          receipt = path;
        }
      }
      const row = {
        category: cat,
        amount: num(amount),
        expense_date: date,
        description: place.trim() || null,
        liters: l,
        odometer_reading: reading, // only a fuel stop keeps a reading: it feeds the consumption maths and raises the car's (Q158)
        full_tank: fuel ? fullTank : true,
        ...(receipt ? { receipt_url: receipt } : {}),
      };
      const { data, error: failed } = await (expenseId
        ? supabase.from('expenses').update(row).eq('id', expenseId)
        : supabase.from('expenses').insert({ vehicle_id: vehicle.id, ...row })
      ).select('id').single();
      if (failed) throw failed;
      refreshRecords(qc);
      leave();
      if (expenseId) return toast(t('capture.quick.saved'));
      toast(t('capture.quick.saved'), {
        label: t('capture.quick.undo'),
        onPress: async () => {
          await supabase.from('expenses').delete().eq('id', data.id);
          refreshRecords(qc);
        },
      });
    } catch (e) {
      setError(errorText(e as Error));
      setBusy(false);
    }
  };

  return (
    // A formSheet lays out one scroll view as its root; a header or footer beside it gets hidden under it.
    <ScrollView className="flex-1 bg-white" contentContainerClassName="gap-3 px-5 pt-3" contentContainerStyle={{ paddingBottom: bottom + 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View className="h-1 w-[38px] self-center rounded-full bg-tick" />
      <View className="flex-row items-center justify-between">
        <Text variant="heading">{t(editing ? 'capture.quick.editTitle' : 'expenses.sheet.title')}</Text>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('capture.quick.close')} onPress={router.back} hitSlop={7} className="h-10 w-10 items-center justify-center rounded-full bg-paper">
          <X size={18} color={c.ink} />
        </PressableScale>
      </View>

      {/* The amount: big and thin, the currency beside it. */}
      <View className="gap-1 rounded-[24px] bg-paper px-4 pb-4 pt-3.5">
        <Text variant="caption" className="text-muted">{t('expenses.sheet.amount')}</Text>
        <View className="flex-row items-end justify-end gap-2" style={{ direction: 'ltr' }}>
          <Text variant="caption" className="pb-3 text-muted">{t('expenses.currency')}</Text>
          <TextInput
            {...numField(amount, setAmount, 'money')}
            returnKeyType="done"
            inputAccessoryViewID={KEYBOARD_DONE_ID}
            placeholder="0"
            placeholderTextColor={c.tick}
            autoFocus={!editing}
            accessibilityLabel={t('expenses.sheet.amount')}
            className="min-w-[60px] p-0 text-ink"
            style={{ fontFamily: 'Poppins_300Light', fontSize: 56, lineHeight: 64, letterSpacing: -2.2, textAlign: 'right', fontVariant: ['tabular-nums'] }}
          />
        </View>
      </View>

      <View className="flex-row flex-wrap gap-2">
        {cats.map((k) => (
          <OptionPill key={k} size="sm" className="px-4" label={t(`expenses.chip.${k}`)} selected={cat === k} onPress={() => setCat(k)} />
        ))}
      </View>

      {fuel ? (
        <>
          <View className="flex-row gap-2.5">
            <Field className="flex-1" label={t('expenses.liters')} {...numField(liters, setLiters, 'liters')} returnKeyType="done" />
            <Field className="flex-1" label={t('expenses.reading')} {...numField(odo, setOdo)} returnKeyType="done" error={tooLow ? t('errors.lowerReading') : undefined} />
          </View>
          <ToggleRow value={fullTank} onChange={setFullTank} label={t('expenses.fullTank')} className="gap-3 px-1">
            <View className="flex-1 gap-0.5">
              <Text variant="label">{t('expenses.fullTank')}</Text>
              <Text variant="caption" className="text-muted">{t('expenses.fullTankHint')}</Text>
            </View>
          </ToggleRow>
        </>
      ) : null}

      <View className="flex-row gap-2.5">
        <Field className="flex-1" label={t('expenses.place')} value={place} onChangeText={setPlace} maxLength={200} />
        <PressableScale accessibilityRole="button" accessibilityLabel={`${t('expenses.date')}: ${when}`} onPress={pickDay} className="min-h-[52px] flex-row items-center gap-2 rounded-[18px] bg-paper px-3.5">
          <Calendar size={16} color={c.muted} />
          <Text variant="caption" className="text-ink">{when}</Text>
        </PressableScale>
      </View>
      {showPicker && Platform.OS === 'ios' ? <IosDatePicker date={date} onChange={(d) => setDate(d.toLocaleDateString('en-CA'))} locale={arabic ? 'ar' : 'en'} /> : null}

      {card ? null : (
        <PressableScale
          accessibilityRole="button"
          onPress={attach}
          disabled={!online}
          className={`min-h-[64px] flex-row items-center gap-3 rounded-[24px] bg-paper px-4 py-3 ${online ? '' : 'opacity-50'}`}
          style={{ boxShadow: shadows.hair }}>
          <View className="h-10 w-10 items-center justify-center rounded-full bg-white">
            <Camera size={20} color={c.ink} />
          </View>
          <View className="flex-1">
            <Text variant="label" numberOfLines={1}>{t('expenses.sheet.receipt')}</Text>
            <Text variant="caption" className="text-muted" numberOfLines={2}>{t(!online ? 'toast.photoOffline' : photo || expense?.receipt_url ? 'capture.manual.attached' : 'expenses.sheet.receiptSub')}</Text>
          </View>
        </PressableScale>
      )}

      {error ? <Note tone="warning" text={error} /> : null}
      <Button title={t('capture.quick.save')} onPress={() => once(save)} disabled={!valid} loading={busy} />
      {expenseId && filled ? (
        <PressableScale accessibilityRole="button" onPress={remove} className="h-[48px] items-center justify-center">
          <Text variant="label" className="text-danger">{t('capture.quick.delete')}</Text>
        </PressableScale>
      ) : null}
      <KeyboardDone />
    </ScrollView>
  );
}
