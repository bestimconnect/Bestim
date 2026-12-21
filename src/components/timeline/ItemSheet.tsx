import { useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PartArt } from '@/components/PartArt';
import { toastError } from '@/components/Toast';
import { Button, Stepper, Text, ToggleRow } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { lifeFraction } from '@/lib/parts';
import { type Part } from '@/lib/queries';
import { refreshRecords } from '@/lib/removeRecord';
import { openManual } from '@/lib/reading';
import { snoozePart } from '@/lib/snooze';
import { supabase } from '@/lib/supabase';
import { BottomSheet } from './BottomSheet';
import { Num } from './Num';
import { Ticks } from './Ticks';
import { weeksLeft } from './pace';
import { prefKey, usePref, useSchedulePrefs } from './schedulePrefs';

const n = (x: number) => x.toLocaleString('en-US');
export const partIntervals = (p: Part) => ({ km: p.intervalKm, months: p.intervalMonths });
const toneOf = (s: Part['status']) => (s.state === 'overdue' ? 'late' : s.state === 'soon' ? 'soon' : 'ok') as 'ok' | 'soon' | 'late';

/** The Item sheet (design `it`) and its Edit schedule sheet (`es`), opened from a Coming-up row. */
export function ItemSheet({ part, vehicleId, unit, perDay, onClose }: { part: Part | null; vehicleId: string; unit: string; perDay: number | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Part | null>(part); // keeps the content while the sheet slides out
  if (part && part !== last) setLast(part);
  const p = part ?? last;
  const pref = usePref(vehicleId, p?.id ?? '');
  const close = () => { setEditing(false); onClose(); };
  if (!p) return null;
  const name = i18n.language === 'ar' ? p.name_ar : p.name_en;
  const { km, months } = partIntervals(p);
  const s = p.status;
  const life = s.state === 'overdue' ? 0 : 1 - lifeFraction(s, km).used;
  const weeks = weeksLeft(s, pref.predict ? perDay : null);
  const late = s.state === 'overdue';
  const byKm = s.remainingKm != null && (!late || s.remainingKm < 0 || s.remainingDays == null);
  const fmt = (iso: string) => format(parseISO(iso), 'd MMM', { locale: i18n.language === 'ar' ? ar : enUS });
  return (
    <BottomSheet open={!!part} onClose={close}>
      {editing ? (
        <Schedule part={p} vehicleId={vehicleId} name={name} unit={unit} onDone={close} onBack={() => setEditing(false)} />
      ) : (
        <>
          <View className="flex-row items-center gap-3">
            <PartArt nameEn={p.art} size={48} state={s.state === 'overdue' ? 'late' : s.state} />
            <Text variant="heading" className="flex-1 font-normal" numberOfLines={1}>{name}</Text>
          </View>
          <View className="rounded-[24px] bg-paper px-4 py-4">
            {/* Overdue: "Overdue" and by how much (km, or days when only the date passed), like the part page (BUG-046). */}
            <Text variant="caption" className={late ? 'text-late' : 'text-muted'}>{t(late ? 'tl.overdue' : 'tl.left')}</Text>
            <View className="mt-1.5 flex-row items-end justify-between">
              {byKm ? <Num value={n(Math.abs(s.remainingKm!))} unit={unit} size={44} fit={false} /> : <Num value={s.remainingDays != null ? n(Math.abs(s.remainingDays)) : '—'} unit={t('tl.days')} size={44} fit={false} />}
              {weeks != null && weeks > 0 ? <Text variant="caption" className="pb-1.5 text-muted">{t('tl.about', { count: weeks })}</Text> : null}
            </View>
            {p.snoozedUntil ? <Text variant="caption" className="mt-1 text-muted">{t('tl.snoozedUntil', { date: fmt(p.snoozedUntil) })}</Text> : null}
            <View className="mt-3"><Ticks n={12} on={Math.round(life * 12)} tone={toneOf(s)} height={26} /></View>
          </View>
          <View className="flex-row justify-between px-0.5">
            <Text variant="caption" className="text-muted">{t('tl.every')}</Text>
            <Text variant="label" className="font-normal">{km != null && months != null ? t('tl.everyV', { km: n(km), u: unit, m: months }) : km != null ? `${n(km)} ${unit}` : months != null ? t('parts.months', { m: months }) : '—'}</Text>
          </View>
          <View className="flex-row justify-between px-0.5">
            <Text variant="caption" className="text-muted">{t('tl.last')}</Text>
            <Text variant="label" className="font-normal">{[p.lastKm != null ? `${n(p.lastKm)} ${unit}` : null, p.lastDate ? fmt(p.lastDate) : null].filter(Boolean).join(' · ')}</Text>
          </View>
          <Button title={t('tl.markDone')} onPress={() => { close(); openManual({ vehicleId, trackedId: p.id }); }} />
          <View className="flex-row gap-2.5">
            <Button className="flex-1" variant="soft" size="sm" title={t(p.snoozedUntil ? 'tl.unsnooze' : 'tl.snooze')} loading={busy} onPress={async () => { setBusy(true); if (await snoozePart(p.id, false, !!p.snoozedUntil)) close(); setBusy(false); }} />
            <Button className="flex-[1.3]" variant="soft" size="sm" title={t('tl.edit')} onPress={() => setEditing(true)} />
          </View>
        </>
      )}
    </BottomSheet>
  );
}

function Schedule({ part, vehicleId, name, unit, onDone, onBack }: { part: Part; vehicleId: string; name: string; unit: string; onDone: () => void; onBack: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const cur = partIntervals(part);
  // R3-004: a rule the part does not have stays off until the user turns it on; saving never adds one.
  const [km, setKm] = useState(cur.km ?? 5000);
  const [months, setMonths] = useState(cur.months ?? 6);
  const [kmOn, setKmOn] = useState(cur.km != null);
  const [monthsOn, setMonthsOn] = useState(cur.months != null);
  const pref = usePref(vehicleId, part.id);
  const [predict, setPredict] = useState(pref.predict);
  const [remindKm, setRemindKm] = useState(pref.remindKm);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    useSchedulePrefs.getState().save(prefKey(vehicleId, part.id), { predict, remindKm });
    setBusy(true);
    const changes: { interval_km?: number | null; interval_months?: number | null } = {};
    const nextKm = kmOn ? km : null;
    const nextMonths = monthsOn ? months : null;
    if (nextKm !== cur.km) changes.interval_km = nextKm ?? 0; // 0, not null: null would bring the catalog default back
    if (nextMonths !== cur.months) changes.interval_months = nextMonths ?? 0;
    // This car's interval for the part lives on its tracked item (no 24-hour rule: a schedule is a setting, not history).
    let error: { message: string } | null = null;
    if (Object.keys(changes).length) error = (await supabase.from('tracked_items').update(changes).eq('id', part.id)).error;
    setBusy(false);
    if (error) return toastError(errorText(error));
    refreshRecords(qc);
    onDone();
  };
  return (
    <>
      <Text variant="heading" className="font-normal" onPress={onBack}>{t('tl.editTitle', { name })}</Text>
      <ToggleRow value={kmOn} onChange={(v) => (v || monthsOn) && setKmOn(v)} label={t('tl.useKm')} className="gap-3 rounded-input bg-paper px-4 py-3">
        <Text variant="label" className="flex-1 font-normal">{t('tl.useKm')}</Text>
      </ToggleRow>
      {kmOn ? <Stepper label={t('tl.byKm', { u: unit })} value={km} unit={unit} step={500} min={500} onChange={setKm} /> : null}
      <ToggleRow value={monthsOn} onChange={(v) => (v || kmOn) && setMonthsOn(v)} label={t('tl.useMonths')} className="gap-3 rounded-input bg-paper px-4 py-3">
        <Text variant="label" className="flex-1 font-normal">{t('tl.useMonths')}</Text>
      </ToggleRow>
      {monthsOn ? <Stepper label={t('tl.byMonths')} value={months} unit={t('tl.months')} step={1} min={1} onChange={setMonths} /> : null}
      <ToggleRow value={predict} onChange={setPredict} label={t('tl.predict')} className="gap-3 rounded-input bg-paper px-4 py-3">
        <View className="flex-1">
          <Text variant="label" className="font-normal">{t('tl.predict')}</Text>
          <Text variant="caption" className="text-muted">{t('tl.predictSub')}</Text>
        </View>
      </ToggleRow>
      <Stepper label={t('tl.remindBefore')} value={remindKm} unit={unit} step={100} min={0} max={5000} onChange={setRemindKm} />
      <Button title={t('tl.save')} loading={busy} onPress={save} />
    </>
  );
}
