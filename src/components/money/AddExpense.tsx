import { useQueryClient } from '@tanstack/react-query';
import { recordLocation } from '@/lib/location';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { ar as arLocale, enUS } from 'date-fns/locale';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowRight, Calendar, Camera, Gauge, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { IosDatePicker, openDatePicker } from '@/components/DatePick';
import { toast } from '@/components/Toast';
import { PartArt } from '@/components/PartArt';
import { Button, Chip, Field, Note, PressableScale, Progress, Text, ToggleRow, useSheetBottom } from '@/components/ui';
import { categoryArtName } from './categoryArt';
import { blockFeature, useEntitlements } from '@/lib/entitlements';
import { errorText } from '@/lib/errors';
import { pickPhoto } from '@/lib/photo';
import { num, numField, shown } from '@/lib/numberInput';
import { maxJump } from '@/lib/odometerScan';
import { hasReading } from '@/lib/reading';
import { useFuelPrice } from '@/lib/fuelPrice';
import { useOnce } from '@/lib/useOnce';
import { useOnline } from '@/lib/online';
import { newLogId } from '@/lib/saveLog';
import { useCurrentVehicle, useExpenses, useVehicle } from '@/lib/queries';
import { refreshRecords, removeRecord } from '@/lib/removeRecord';
import { pickOption, useAskBeforeLeaving, useEdited } from '@/lib/sheet';
import { useIsOwner } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { shadows, useColors } from '@/lib/theme';
import { useVoiceBatch } from '@/stores/voiceBatch';
import type { ExpenseCategory } from '@/lib/voiceRecords';

// The one expense sheet (Q171), at /capture: + › يدوي › بنزين أو مصروف تاني, the Expenses +, and tapping a cost (?expenseId, with Delete).
// ?batch=<key> edits one expense card of the voice review list (capture/review-all) and Save writes back to that list.
// Add = two steps (UX-6B-2, record-flow e1–e2): 1. what (picture tiles), 2. how much (one big amount; date and reading as tags).
// Edit opens on step 2. Fuel adds litres, "full tank" and the reading (other costs keep no reading); the place, a receipt.
const CATS = ['fuel', 'parking', 'tolls', 'insurance', 'registration', 'wash', 'parts', 'other']; // a service goes through /add-record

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
  const { vehicleId, expenseId, batch, fromPage, cat: preset } = useLocalSearchParams<{ vehicleId?: string; expenseId?: string; batch?: string; fromPage?: string; cat?: string }>(); // fromPage: opened from the expense's own page; cat: start on that category (Home's fuel chip, BUG-043)
  const [card] = useState(() => useVoiceBatch.getState().records.find((r) => r.key === batch && r.kind === 'expense'));
  const expense = (useExpenses().data ?? []).find((e) => e.id === expenseId);
  const current = useCurrentVehicle().vehicle;
  const vehicle = useVehicle(vehicleId ?? expense?.vehicle_id ?? card?.vehicleId).vehicle ?? current;
  const ent = useEntitlements().data;
  const online = useOnline();
  const editing = !!(expenseId || card);
  const mine = useIsOwner(expense);
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState(preset ?? 'fuel');
  const [litersRaw, setLiters] = useState('');
  const [litersTyped, setLitersTyped] = useState(false); // typed by hand: never touched by the estimate
  const [fullTank, setFullTank] = useState(true); // consumption is measured between full tanks (Q91)
  const [odo, setOdo] = useState('');
  const [place, setPlace] = useState('');
  const [date, setDate] = useState(daysAgo(0));
  const [showPicker, setShowPicker] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newId] = useState(newLogId); // made once per sheet: a retry after a lost reply writes the same row, not a copy (BUG-059)
  const [filled, setFilled] = useState(!editing); // edit: the form waits for the saved cost
  const [step, setStep] = useState(editing || preset ? 2 : 1);
  const [showOdo, setShowOdo] = useState(false);
  const once = useOnce();
  // Petrol price set in the dashboard: litres are estimated as amount / price until the person types their own (never overwritten after that).
  const fuelPrice = useFuelPrice(vehicle?.fuel_grade);
  const litersEstimated = cat === 'fuel' && !editing && !litersTyped && !!fuelPrice && num(amount) > 0;
  const liters = litersEstimated ? String(Math.round((num(amount) / fuelPrice!) * 10) / 10) : litersRaw; // derived, so the estimate follows the amount and a typed value always wins
  const pass = useAskBeforeLeaving(useEdited([amount, liters, odo, place, photo], filled)); // Q167: only what was typed counts
  const [error, setError] = useState<string | null>(null);
  const arabic = i18n.language === 'ar';
  const locale = arabic ? arLocale : enUS;
  const fuel = cat === 'fuel';
  const reading = fuel && odo.trim() ? Math.round(num(odo)) : null;
  // A new cost dated today can't carry a reading below the car's (older dates are history; an edit may fix the record that set it).
  const tooLow = !editing && reading != null && date === daysAgo(0) && reading < (vehicle?.current_odometer ?? 0);
  // BUG-005: nor one far above it (a typo): the same pace as the update screen; the server raises the car only within it too.
  const tooHigh = reading != null && !!vehicle && hasReading(vehicle) && reading > vehicle.current_odometer
    + maxJump(vehicle.odometer_unit, differenceInCalendarDays(new Date(), parseISO(vehicle.odometer_updated_at!)));
  const valid = filled && !!vehicle && num(amount) > 0 && !tooLow && !tooHigh;
  const when = date === daysAgo(0) ? t('capture.quick.today') : date === daysAgo(1) ? t('capture.quick.yesterday') : format(new Date(`${date}T00:00:00`), 'd MMM', { locale });
  const BackIcon = arabic ? ArrowRight : ArrowLeft;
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
    const how = openDatePicker(date, setDate);
    if (how === 'inline') setShowPicker(!showPicker);
    if (how) return;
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

  const toService = () => {
    pass();
    router.back(); // a sheet is closed with back()
    router.push({ pathname: '/add-record', params: { vehicleId: vehicle?.id } });
  };

  const leave = () => {
    pass();
    router.back();
  };

  const remove = () => {
    pass();
    router.dismiss(fromPage ? 2 : 1); // the deleted expense's page under the sheet closes too (BUG-051)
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
        : supabase.from('expenses').upsert({ id: newId, vehicle_id: vehicle.id, ...row })
      ).select('id').single();
      if (failed) throw failed;
      refreshRecords(qc);
      if (!expenseId) recordLocation('expense', data.id); // not awaited: never slows or fails the save
      if (!expenseId && online) {
        pass();
        return router.replace({ pathname: '/expense/[id]', params: { id: data.id, stamp: '1' } }); // the receipt, with the "تم" stamp
      }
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

  // R4-B-05: someone else's cost (family car) opens as its receipt, without edit or delete.
  if (expenseId && !mine) return <Redirect href={{ pathname: '/expense/[id]', params: { id: expenseId } }} />;
  return (
    // A formSheet lays out one scroll view as its root; a header or footer beside it gets hidden under it.
    <ScrollView showsVerticalScrollIndicator={false} className="flex-1 bg-white" contentContainerClassName="gap-3 px-5 pt-3" contentContainerStyle={{ paddingBottom: bottom + 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View className="h-1 w-[38px] self-center rounded-full bg-tick" />
      {editing ? null : <Progress value={step / 2} />}
      <View className="flex-row items-center justify-between">
        {step === 2 && !editing ? (
          <PressableScale accessibilityRole="button" accessibilityLabel={t('expenseFlow.back')} onPress={() => setStep(1)} hitSlop={7} className="h-10 w-10 items-center justify-center rounded-full bg-paper">
            <BackIcon size={18} color={c.ink} />
          </PressableScale>
        ) : <View className="h-10 w-10" />}
        <Text variant="caption" className="text-muted">{editing ? '' : t('expenseFlow.step', { n: step })}</Text>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('capture.quick.close')} onPress={router.back} hitSlop={7} className="h-10 w-10 items-center justify-center rounded-full bg-paper">
          <X size={18} color={c.ink} />
        </PressableScale>
      </View>
      <Text variant="title" className="text-center">{t(editing ? 'capture.quick.editTitle' : step === 1 ? 'expenseFlow.what' : 'expenseFlow.howMuch')}</Text>

      {step === 1 ? (
        <>
          <View className="flex-row flex-wrap justify-between" style={{ rowGap: 10 }}>
            {cats.map((k) => (
              <PressableScale
                key={k}
                accessibilityRole="button"
                accessibilityState={{ selected: cat === k }}
                onPress={() => { setCat(k); setStep(2); }}
                className={`min-h-[108px] items-center justify-center gap-1.5 rounded-[20px] bg-paper px-1 py-3 ${cat === k ? 'border-2 border-ink' : ''}`}
                style={{ width: '31.5%' }}>
                <PartArt nameEn={categoryArtName(k)} size={52} />
                <Text variant="caption" className="text-center text-ink" numberOfLines={1}>{t(`expenses.chip.${k}`)}</Text>
              </PressableScale>
            ))}
          </View>
          {editing ? null : (
          <PressableScale accessibilityRole="link" onPress={toService} className="min-h-[48px] items-center justify-center">
            <Text variant="label" className="text-muted">{t('expenseFlow.service')}</Text>
          </PressableScale>
          )}
        </>
      ) : null}

      {step === 2 ? (
      <>
      {/* The amount: one big thin number, the currency beside it. */}
      <View className="flex-row items-end justify-center gap-2 py-2" style={{ direction: 'ltr' }}>
        <TextInput
          {...numField(amount, setAmount, 'money')}
          returnKeyType="done"
          placeholder="0"
          placeholderTextColor={c.tick}
          autoFocus={!editing}
          accessibilityLabel={t('expenses.sheet.amount')}
          className="min-w-[60px] p-0 text-ink"
          style={{ fontFamily: 'Poppins_300Light', fontSize: amount.length > 6 ? 40 : 64, lineHeight: Platform.OS === 'android' ? (amount.length > 6 ? 48 : 72) : undefined, /* iPhone cuts the top of typed digits with a fixed line height */  letterSpacing: -2.4, maxWidth: '80%', textAlign: 'center', fontVariant: ['tabular-nums'], includeFontPadding: false, textAlignVertical: 'center' }}
          // Android's extra font padding inside the fixed line height cut the top of the grey "0" (BUG-052, as BUG-017).
        />
        <Text variant="caption" className="pb-3 text-muted">{t('expenses.currency')}</Text>
      </View>

      {/* What is already known, as tags: tap one to change it. */}
      <View className="flex-row flex-wrap justify-center gap-2">
        <Chip label={t(`expenses.chip.${cat}`)} onPress={() => setStep(1)} />
        <Chip icon={Calendar} label={when} onPress={pickDay} a11y={`${t('expenses.date')}: ${when}`} />
        {fuel ? <Chip icon={Gauge} label={odo.trim() ? `${shown(odo)} ${t(`home.${vehicle?.odometer_unit ?? 'km'}`)}` : t('expenseFlow.reading')} onPress={() => setShowOdo(!showOdo)} a11y={t('expenses.reading')} /> : null}
      </View>
      {showPicker && Platform.OS === 'ios' ? <IosDatePicker date={date} onChange={setDate} /> : null}

      {fuel ? (
        <>
          <View className="flex-row gap-2.5">
            <Field className="flex-1" label={t('expenses.liters')} {...numField(liters, (v) => { setLitersTyped(true); setLiters(v); }, 'liters')} returnKeyType="done" />
            {showOdo || tooLow || tooHigh ? <Field className="flex-1" label={t('expenses.reading')} {...numField(odo, setOdo)} returnKeyType="done" autoFocus={showOdo && !odo} error={tooLow ? t('errors.lowerReading') : tooHigh ? t('errors.farReading', { value: vehicle?.current_odometer.toLocaleString('en-US') }) : undefined} /> : null}
          </View>
          {litersEstimated ? <Text variant="caption" className="px-1 text-muted">{t('expenses.litersEstimate', { price: fuelPrice })}</Text> : null}
          <ToggleRow value={fullTank} onChange={setFullTank} label={t('expenses.fullTank')} className="gap-3 px-1">
            <View className="flex-1 gap-0.5">
              <Text variant="label">{t('expenses.fullTank')}</Text>
              <Text variant="caption" className="text-muted">{t('expenses.fullTankHint')}</Text>
            </View>
          </ToggleRow>
        </>
      ) : null}

      <Field label={t('expenses.place')} value={place} onChangeText={setPlace} maxLength={200} />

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

      {/* R4-B-17: the offline message goes by itself when the network is back */}
      {error && !(online && error === t('errors.network')) ? <Note tone="warning" text={error} /> : null}
      <Button title={t('capture.quick.save')} onPress={() => once(save)} disabled={!valid} loading={busy} />
      {expenseId && filled ? (
        <PressableScale accessibilityRole="button" onPress={remove} className="h-[48px] items-center justify-center">
          <Text variant="label" className="text-danger">{t('capture.quick.delete')}</Text>
        </PressableScale>
      ) : null}
      </>
      ) : null}
    </ScrollView>
  );
}
