import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addDays, format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera, Fuel, ListTree, Plus, Repeat } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/PageHeader';
import { toast, toastError } from '@/components/Toast';
import { Button, Card, Chip, Field, FooterBar, Note, PressableScale, Text } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { searchCatalog, type CatalogJob, type CatalogPart, type Hit } from '@/lib/catalogSearch';
import { afterRecordSaved } from '@/lib/notifications';
import { useOnline } from '@/lib/online';
import { NUM_MAX, num, numField, shown } from '@/lib/numberInput';
import { useOnce } from '@/lib/useOnce';
import { pickPhoto } from '@/lib/photo';
import { askForCar } from '@/lib/reading';
import { useCarParts, useCurrentVehicle, useServiceJobMap, useServiceTypes, useVehicle, useVisit } from '@/lib/queries';
import { forgetSave, watchedSaves } from '@/lib/queryClient';
import { isFresh } from '@/lib/quickAdd';
import { refreshRecords } from '@/lib/removeRecord';
import { newLogId } from '@/lib/saveLog';
import { SAVE_VISIT_KEY, saveVisit, type SaveVisitInput } from '@/lib/saveVisit';
import { bilingual, usePartSearch, useSpecialists, useVisits, type CatalogPick } from '@/lib/services';
import { pickOption, sheet, useAskBeforeLeaving, useEdited } from '@/lib/sheet';
import { supabase } from '@/lib/supabase';
import { buildJobs, fromVoiceCard, jobTotal, type DraftJob } from '@/lib/visitDraft';
import { useVoiceBatch } from '@/stores/voiceBatch';
import { useColors } from '@/lib/theme';

// v2 flow 14 "Add a record by hand": ONE ladder. Find (due now, repeat last visit, recent, common, or type: jobs then parts, with Arabic aliases)
// → Quick form (job + total cost + Save) → "Add details" (labor / parts / consumables, suggested items, phone, notes, receipt)
// → "Add another job" (summary with subtotals and the visit total). Search runs on the phone (lib/catalog.ts), so it is instant and works offline;
// saving goes through save_visit and, offline, waits in the mutation queue. Target: an oil change in 3 taps.
// Opened with ?trackedId (a part's "Mark done"), ?jobId (Home's empty-card chips) or ?serviceTypeId (old links, through service_type_job_map) it starts on that job.
// ?visitId edits that visit (free for 24 hours, then with a reason: Q149). ?batch=<key> edits one voice card and Save writes back to
// the review list (capture/review-all), not the database. ?notice = a voice fallback line shown on top.
type Step = 'find' | 'quick' | 'details' | 'summary';
const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });
const today = () => format(new Date(), 'yyyy-MM-dd');
const key = () => Math.random().toString(36).slice(2);
const NOTICES = { micDenied: 'capture.micDenied', aiFailed: 'capture.batch.aiFailed', dailyLimit: 'capture.batch.dailyLimit' } as const;
const MONEY = ['cost', 'labor', 'partsAmt', 'consumables', 'chosen', 'detailed'];

export default function AddRecordScreen() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const arabic = i18n.language === 'ar';
  const locale = arabic ? ar : enUS;
  const online = useOnline();
  const p = useLocalSearchParams<{ vehicleId?: string; serviceTypeId?: string; trackedId?: string; jobId?: string; visitId?: string; batch?: string; notice?: keyof typeof NOTICES }>();
  const qc = useQueryClient();
  const { vehicle: current } = useCurrentVehicle();
  const saved = useVisit(p.visitId).data;
  const [card] = useState(() => useVoiceBatch.getState().records.find((r) => r.key === p.batch && r.kind === 'maintenance'));
  const vehicleId = saved?.vehicle_id ?? card?.vehicleId ?? p.vehicleId ?? current?.id;
  const car = useVehicle(vehicleId).vehicle; // the car being logged for, not always the current one
  const carParts = useCarParts(car).parts;
  const jobMap = useServiceJobMap().data;
  const { jobs: catJobs, parts: catParts, load, ready } = useCatalog();
  const specialists = useSpecialists().data ?? [];
  const visits = useVisits(vehicleId).data ?? [];
  const oldTypes = useServiceTypes().data ?? [];
  const save = useMutation<string, Error, SaveVisitInput>({ mutationKey: SAVE_VISIT_KEY });

  const [step, setStep] = useState<Step>('find');
  const [q, setQ] = useState('');
  const [jobs, setJobs] = useState<DraftJob[]>([]);
  const [at, setAt] = useState(0); // the job being edited
  const [date, setDate] = useState(today());
  const [km, setKm] = useState(car?.current_odometer ? String(car.current_odometer) : '');
  const [workshop, setWorkshop] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const once = useOnce();
  const [error, setError] = useState('');
  const [filled, setFilled] = useState(false); // a start (visit, card, part) is applied once
  const [needsReason, setNeedsReason] = useState(false); // the server said the visit is older than it looked
  const [reason, setReason] = useState('');
  // Q167: only what was typed counts (picking a job or a day alone closes at once).
  const pass = useAskBeforeLeaving(useEdited([jobs.map((j) => [j.cost, j.labor, j.partsAmt, j.consumables].join('')).join(''), km, phone, notes, photoUri, reason], filled) && !busy);
  const reasonMode = !!saved && (!isFresh(saved.created_at) || needsReason);
  const job = jobs[at];
  const unit = t(`vehicles.unit.${(car?.odometer_unit ?? 'km') as 'km'}`);

  useEffect(() => { load(); }, [load]);
  const jobById = useMemo(() => new Map(catJobs.map((j) => [j.id, j])), [catJobs]);

  const nameOfJob = (id: string | null) => (id ? jobById.get(id) : undefined);
  const due = new Set(carParts.filter((x) => x.status.state !== 'ok' && x.jobTypeId).map((x) => x.jobTypeId!));
  const recent = new Map<string, number>();
  visits.slice(0, 20).forEach((v) => v.jobs.forEach((j) => j.job_type_id && recent.set(j.job_type_id, (recent.get(j.job_type_id) ?? 0) + 1)));
  const fuel = (car as { fuel_type?: string } | null)?.fuel_type;
  const hits = q.trim() ? searchCatalog(q, catJobs, catParts, fuel, { due, recent }) : [];

  // ── start a job ──
  const lastWorkshopFor = (jobTypeId?: string) => visits.find((v) => v.workshop_name && v.jobs.some((j) => j.job_type_id === jobTypeId))?.workshop_name ?? '';
  const startJob = (d: Pick<DraftJob, 'jobTypeId' | 'customName' | 'nameEn' | 'nameAr' | 'specialist'> & Partial<DraftJob>) => {
    const next: DraftJob = { key: key(), cost: '', detailed: false, labor: '', partsAmt: '', consumables: '', chosen: [], ...d };
    setJobs((js) => [...js, next]);
    setAt(jobs.length);
    if (!workshop) setWorkshop(lastWorkshopFor(d.jobTypeId));
    setStep('quick');
  };
  const fromJob = (j: CatalogJob) => startJob({ jobTypeId: j.id, nameEn: j.name_en, nameAr: j.name_ar, specialist: j.specialist_key });
  const fromPart = (x: CatalogPart) => startJob({ customName: arabic ? x.name_ar : x.name_en, nameEn: x.name_en, nameAr: x.name_ar, specialist: 'other', chosen: [{ id: x.id, name_en: x.name_en, name_ar: x.name_ar }] });
  const fromCustom = () => startJob({ customName: q.trim(), nameEn: q.trim(), nameAr: q.trim(), specialist: 'other' });
  /* eslint-disable react-hooks/set-state-in-effect */
  // Where the form starts: a saved visit, a voice card, a part ("Mark done"), or an old service type link.
  useEffect(() => {
    if (filled || !ready) return;
    const s = (x: number | null | undefined) => (x != null ? String(x) : '');
    if (p.visitId) {
      if (!saved) return;
      const js: DraftJob[] = saved.jobs
        .slice()
        .sort((a, b) => a.sort - b.sort)
        .map((j) => {
          const jt = jobById.get(j.job_type_id ?? '');
          const sum = j.line_items.reduce((t, li) => t + Number(li.total), 0);
          return {
            key: key(), jobTypeId: j.job_type_id ?? undefined, customName: j.custom_name ?? undefined,
            nameEn: jt?.name_en ?? j.custom_name ?? '', nameAr: jt?.name_ar ?? j.custom_name ?? '', specialist: j.specialist_key,
            cost: s(sum || null), detailed: false, labor: s(j.line_items.find((li) => li.type === 'labor')?.total || null), partsAmt: '', consumables: '', chosen: [],
            items: j.line_items.map(({ id: _i, job_id: _j, ...li }) => li), extra: { specialist_name: j.specialist_name, position: j.position, notes: j.notes },
          };
        });
      setJobs(js);
      setDate(saved.visit_date);
      setKm(s(saved.odometer));
      setWorkshop(saved.workshop_name ?? '');
      setPhone(saved.workshop_phone ?? '');
      setNotes(saved.notes ?? '');
      setStep(js.length > 1 ? 'summary' : 'quick');
    } else if (card?.kind === 'maintenance') {
      if (!jobMap || !oldTypes.length) return;
      const js = card.jobs ?? [fromVoiceCard(card, key(), oldTypes, jobMap, catJobs)];
      setJobs(js);
      setDate(card.date ?? today());
      setKm(s(card.odometer));
      setWorkshop(card.location);
      setNotes(card.notes);
      setPhotoUri(card.photoUri);
      setStep(js.length > 1 ? 'summary' : 'quick');
    } else if (p.trackedId) {
      const part = carParts.find((x) => x.id === p.trackedId);
      if (!part) return;
      const j = jobById.get(part.jobTypeId ?? '');
      if (j) fromJob(j);
      else setQ(arabic ? part.name_ar : part.name_en);
    } else if (p.jobId) {
      const j = jobById.get(p.jobId);
      if (j) fromJob(j);
    } else if (p.serviceTypeId) {
      if (!jobMap || !oldTypes.length) return;
      const j = jobById.get(jobMap[p.serviceTypeId] ?? '');
      const st = oldTypes.find((x) => x.id === p.serviceTypeId);
      if (j) fromJob(j);
      else if (st) setQ(arabic ? st.name_ar : st.name_en);
    }
    setFilled(true);
  }, [filled, ready, saved, card, carParts, jobMap, oldTypes, jobById, p.visitId, p.trackedId, p.jobId, p.serviceTypeId, arabic, catJobs]); // eslint-disable-line react-hooks/exhaustive-deps
  /* eslint-enable react-hooks/set-state-in-effect */
  const pick = (h: Hit) => (h.kind === 'job' ? fromJob(h.row) : fromPart(h.row));
  const browse = () => {
    usePartSearch.setState({
      vehicleId,
      pops: 1,
      onPick: (x: CatalogPick) => {
        const part = catParts.find((y) => y.id === x.id);
        if (part) fromPart(part);
      },
    });
    router.push('/part-browse');
  };
  const repeatLast = () => {
    const v = visits[0];
    if (!v) return;
    const copy: DraftJob[] = v.jobs
      .slice()
      .sort((a, b) => a.sort - b.sort)
      .map((j) => {
        const jt = nameOfJob(j.job_type_id);
        const total = j.line_items.reduce((s, li) => s + Number(li.total), 0);
        return { key: key(), jobTypeId: j.job_type_id ?? undefined, customName: j.custom_name ?? undefined, nameEn: jt?.name_en ?? j.custom_name ?? '', nameAr: jt?.name_ar ?? j.custom_name ?? '', specialist: j.specialist_key, cost: total ? String(total) : '', detailed: false, labor: '', partsAmt: '', consumables: '', chosen: [] };
      });
    setJobs(copy);
    setAt(0);
    setWorkshop(v.workshop_name ?? '');
    setStep(copy.length > 1 ? 'summary' : 'quick');
  };

  // Touching a cost drops a saved job's own lines: they are rebuilt from the form.
  const total = jobs.reduce((s, j) => s + jobTotal(j), 0);
  // A key that would take the visit total past what the database holds (labour + parts + consumables add up) is ignored, like one past a field's own limit.
  const patch = (d: Partial<DraftJob>) => {
    const money = MONEY.some((k) => k in d);
    if (money && job && total - jobTotal(job) + jobTotal({ ...job, ...d }) > NUM_MAX.money) return;
    setJobs((js) => js.map((j, i) => (i === at ? { ...j, ...d, ...(money ? { items: undefined } : {}) } : j)));
  };
  const specialistName = (k: string) => { const s = specialists.find((x) => x.key === k); return s ? bilingual(s, arabic) : k; };
  const jobName = (j: DraftJob) => (arabic ? j.nameAr : j.nameEn);

  const choosePerson = () =>
    pickOption({ title: t('add.specialist'), options: specialists.map((s) => ({ id: s.key, label: bilingual(s, arabic), also: bilingual({ name_en: s.name_ar, name_ar: s.name_en }, arabic) })), allowCustom: false, onPick: ({ id }) => id && patch({ specialist: id }) });
  const chooseDate = () =>
    pickOption({
      title: t('add.date'),
      options: Array.from({ length: 60 }, (_, i) => { const d = addDays(new Date(), -i); return { id: format(d, 'yyyy-MM-dd'), label: format(d, 'EEEE d MMMM', { locale }) }; }),
      allowCustom: false,
      onPick: ({ id }) => id && setDate(id),
    });

  // ── save ──
  // Field limits match the visits table check (v2_services_schema): workshop 200, phone 30, notes 2000 (BUG-013).
  const submit = async (again = false) => {
    if (!vehicleId) return askForCar();
    if (!jobs.length || busy) return;
    const reading = km.trim() ? num(km) : null;
    if (card) {
      pass();
      useVoiceBatch.getState().update(card.key, { jobs, date, odometer: reading, location: workshop.trim(), notes: notes.trim(), photoUri, cost: total || null, title: jobs.map(jobName).join('، '), error: undefined });
      return router.back();
    }
    if (saved) return editVisit(reading);
    if (reading != null && date >= today() && car && reading < car.current_odometer) return setError(t('add.lowerReading'));
    // Q157: the same job already saved for this car on that day asks once; it is never blocked (a second one can be real).
    const twice = jobs.find((j) => j.jobTypeId && visits.some((v) => v.visit_date === date && v.jobs.some((x) => x.job_type_id === j.jobTypeId)));
    if (twice && !again)
      return sheet(t('add.sameDayTitle', { job: jobName(twice) }), t('add.sameDayBody', { job: jobName(twice) }), [
        { text: t('add.sameDaySave'), onPress: () => once(() => submit(true)) },
        { text: t('add.sameDayCancel'), style: 'cancel' },
      ]);
    setError('');
    // Offline the receipt photo is left out (Q45, like capture): the picker's cache file may be gone by the time the save is sent (BUG-010).
    const input: SaveVisitInput = { client_id: newLogId(), vehicle_id: vehicleId, visit_date: date, odometer: reading, workshop_name: workshop, workshop_phone: phone, notes, photoUri: online ? photoUri : null, jobs: buildJobs(jobs, arabic) };
    setBusy(true);
    try {
      if (!online) {
        save.mutate(input); // paused until the connection is back, kept across restarts
        toast(photoUri ? `${t('add.savedOffline')} ${t('toast.photoOffline')}` : t('add.savedOffline'));
      } else {
        watchedSaves.add(input);
        const id = await save.mutateAsync(input);
        toast(t('add.saved'), { label: t('services.undo'), onPress: async () => { await supabase.rpc('soft_delete_visit', { p_visit_id: id }); save.reset(); } });
      }
      pass();
      router.back();
      afterRecordSaved(); // Q151 (BUG-027): the first saved record, online or queued, asks for reminders once
    } catch (e) {
      forgetSave(input); // the error is on this form; it shouldn't also wait on Timeline
      setBusy(false);
      setError(String((e as { message?: string })?.message).includes('lower_reading') ? t('add.lowerReading') : t('add.failed'));
      toastError(t('add.failed'));
    }
  };

  // Editing a saved visit: online only (a reason may be asked), the same save_visit with the visit's id.
  const editVisit = async (reading: number | null) => {
    if (!online) return toastError(t('errors.network')); // Q45: edits aren't queued
    if (reasonMode && reason.trim().length < 3) return setError(t('capture.quick.why'));
    setError('');
    setBusy(true);
    try {
      await saveVisit({ id: saved!.id, vehicle_id: saved!.vehicle_id, visit_date: date, odometer: reading, workshop_name: workshop, workshop_phone: phone, notes, photos: saved!.photos ?? [], photoUri: online ? photoUri : null, jobs: buildJobs(jobs, arabic), ...(reasonMode ? { reason: reason.trim() } : {}) });
      refreshRecords(qc);
      toast(t('capture.quick.saved'));
      pass();
      router.back();
    } catch (e) {
      setBusy(false);
      if (String((e as { message?: string })?.message).includes('needs_reason')) return setNeedsReason(true);
      setError(t('add.failed'));
    }
  };
  const reasonField = reasonMode ? (
    <>
      <Field label={t('capture.quick.why')} value={reason} onChangeText={setReason} multiline />
      <Text variant="caption" className="text-muted">{t('capture.quick.originalStays')}</Text>
    </>
  ) : null;

  const total$ = (
    <View className="flex-row items-center justify-between px-1 pb-2">
      <Text variant="caption" className="text-muted">{t('add.visitTotal')}</Text>
      <Text variant="label">{n(total)}</Text>
    </View>
  );
  // Q167 (#33): one way back, the top arrow, one step at a time; leaving the form itself asks first when something was typed.
  const back = () => (step === 'find' || step === 'summary' || (step === 'quick' && jobs.length <= 1) ? router.back() : setStep(step === 'details' ? 'quick' : jobs.length > 1 ? 'summary' : 'find'));

  // ═════ FIND ═════
  if (step === 'find') {
    // Each job is offered once (#73, SC-18): due first, then recent, then the most common, always by its catalog name.
    const dueJobs = [...due].map((id) => nameOfJob(id)).filter(Boolean).slice(0, 4) as CatalogJob[];
    const recentJobs = [...recent.keys()].filter((id) => !due.has(id)).map((id) => nameOfJob(id)).filter(Boolean).slice(0, 6) as CatalogJob[];
    const offered = new Set([...dueJobs, ...recentJobs].map((j) => j.id));
    const common = catJobs.filter((j) => j.tracked && !offered.has(j.id) && (!fuel || !j.fuel_types || j.fuel_types.includes(fuel))).slice(0, 8);
    const row = (h: Hit) => (
      <Card key={`${h.kind}-${h.row.id}`} onPress={() => pick(h)} className="px-4 py-3">
        <Text variant="label" numberOfLines={2}>{bilingual(h.row, arabic)}</Text>
        <Text variant="caption" className="text-muted" numberOfLines={1}>{h.alias ? `${bilingual({ name_en: h.row.name_ar, name_ar: h.row.name_en }, arabic)} · ${h.alias}` : bilingual({ name_en: h.row.name_ar, name_ar: h.row.name_en }, arabic)}</Text>
      </Card>
    );
    const group = (label: string, list: CatalogJob[]) =>
      list.length ? (
        // On a white card, so the paper chips read as chips (#71).
        <Card className="gap-2.5 p-3.5">
          <Text variant="caption" className="text-muted">{label}</Text>
          <View className="flex-row flex-wrap gap-2">{list.map((j) => <Chip key={j.id} label={bilingual(j, arabic)} onPress={() => fromJob(j)} />)}</View>
        </Card>
      ) : null;
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
        <PageHeader title={t('add.title')} />
        <ScrollView className="flex-1" contentContainerClassName="gap-4 px-6 pb-8 pt-2" keyboardShouldPersistTaps="handled">
          {p.notice && NOTICES[p.notice] ? <Note tone="info" text={t(NOTICES[p.notice])} /> : null}
          {!online ? <Text variant="caption" className="text-muted">{t('add.offline')}</Text> : null}
          {/* No autoFocus: the keyboard waits for a tap on the box, so the shortcuts below stay in view (SC-18.a). */}
          <Field label={t('add.search')} value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" />
          {q.trim() ? (
            <>
              {hits.filter((h) => h.kind === 'job').length ? <View className="gap-2"><Text variant="caption" className="px-1 text-muted">{t('services.kindJob')}</Text>{hits.filter((h) => h.kind === 'job').map(row)}</View> : null}
              {hits.filter((h) => h.kind === 'item').length ? <View className="gap-2"><Text variant="caption" className="px-1 text-muted">{t('services.kindPart')}</Text>{hits.filter((h) => h.kind === 'item').map(row)}</View> : null}
              {hits.length === 0 ? <Text variant="caption" className="px-1 text-muted">{t('services.noResult')}</Text> : null}
              {hits.length === 0 ? <Card tone="amber" onPress={fromCustom} className="flex-row items-center gap-2 px-4 py-3"><Plus size={18} color={c.ink} /><Text variant="label" className="flex-1">{t('services.custom', { q: q.trim() })}</Text></Card> : null}
            </>
          ) : (
            <>
              {group(t('add.dueNow'), dueJobs)}
              {visits[0] ? (
                <Card onPress={repeatLast} className="flex-row items-center gap-3 px-4 py-3">
                  <Repeat size={18} color={c.ink} />
                  <View className="flex-1">
                    <Text variant="label">{t('add.repeat')}</Text>
                    <Text variant="caption" className="text-muted" numberOfLines={1}>{format(parseISO(visits[0].visit_date), 'd MMM', { locale })} · {visits[0].jobs.map((j) => { const x = nameOfJob(j.job_type_id); return x ? bilingual(x, arabic) : (j.custom_name ?? ''); }).join('، ')}</Text>
                  </View>
                </Card>
              ) : null}
              {group(t('add.recent'), recentJobs)}
              {group(t('add.common'), common)}
            </>
          )}
          <PressableScale accessibilityRole="button" onPress={browse} className="min-h-[48px] flex-row items-center gap-2 self-start px-1 py-2">
            <ListTree size={16} color={c.muted} /><Text variant="caption" className="text-ink">{t('services.browse')}</Text>
          </PressableScale>
          <PressableScale accessibilityRole="button" onPress={() => router.replace('/capture')} className="min-h-[48px] flex-row items-center gap-2 self-start px-1 py-2">
            <Fuel size={16} color={c.muted} /><Text variant="caption" className="text-ink">{t('add.runningCost')}</Text>
          </PressableScale>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ═════ SUMMARY (more than one job) ═════
  if (step === 'summary')
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
        <PageHeader title={t('add.review')} onBack={back} />
        <ScrollView className="flex-1" contentContainerClassName="gap-3 px-6 pb-6 pt-2">
          {jobs.map((j, i) => (
            <Card key={j.key} onPress={() => { setAt(i); setStep('quick'); }} className="flex-row items-center gap-3 px-4 py-3">
              <View className="flex-1">
                <Text variant="label" numberOfLines={1}>{jobName(j)}</Text>
                <Text variant="caption" className="text-muted" numberOfLines={1}>{specialistName(j.specialist)}</Text>
              </View>
              <Text variant="label">{n(jobTotal(j))}</Text>
            </Card>
          ))}
          <Button title={t('add.another')} variant="soft" icon={<Plus size={18} color={c.ink} />} onPress={() => { setQ(''); setStep('find'); }} />
          {reasonField}
          {error ? <Text variant="caption" className="text-danger">{error}</Text> : null}
        </ScrollView>
        <FooterBar inset={false}>{total$}<Button title={t('add.saveVisit')} loading={busy} onPress={() => once(submit)} /></FooterBar>
      </SafeAreaView>
    );

  if (!job) return null;
  // ═════ DETAILS ═════
  if (step === 'details') {
    const suggested = (nameOfJob(job.jobTypeId ?? null)?.suggested_items ?? []).map((id) => catParts.find((x) => x.id === id)).filter(Boolean) as CatalogPart[];
    return (
      <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
        <PageHeader title={jobName(job)} sub={t('add.details')} onBack={back} />
        <KeyboardAvoidingView className="flex-1" behavior="padding">
        <ScrollView className="flex-1" contentContainerClassName="gap-3 px-6 pb-6 pt-2" keyboardShouldPersistTaps="handled">
          <Field label={t('services.labor')} {...numField(job.detailed ? job.labor : '', (v) => patch({ detailed: true, labor: v, partsAmt: job.detailed ? job.partsAmt : job.cost }), 'money')} />
          <Field label={t('services.parts')} {...numField(job.partsAmt, (v) => patch({ detailed: true, partsAmt: v }), 'money')} />
          <Field label={t('services.consumables')} {...numField(job.consumables, (v) => patch({ detailed: true, consumables: v }), 'money')} />
          {suggested.length ? (
            <View className="gap-2">
              <Text variant="caption" className="px-1 text-muted">{t('add.suggested')}</Text>
              <View className="flex-row flex-wrap gap-2">
                {suggested.map((s) => {
                  const on = job.chosen.some((x) => x.id === s.id);
                  return <Chip key={s.id} label={bilingual(s, arabic)} selected={on} onPress={() => patch({ detailed: true, chosen: on ? job.chosen.filter((x) => x.id !== s.id) : [...job.chosen, { id: s.id, name_en: s.name_en, name_ar: s.name_ar }] })} />;
                })}
              </View>
            </View>
          ) : null}
          <Field label={t('add.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} error={phone.length >= 30 ? t('add.phoneMax', { n: 30 }) : undefined} />
          <Field label={t('add.notes')} value={notes} onChangeText={setNotes} multiline maxLength={2000} />
          <Chip icon={Camera} label={photoUri ? t('add.receiptDone') : t('add.receipt')} selected={!!photoUri} onPress={async () => { const u = await pickPhoto(); if (u) setPhotoUri(u); }} />
          {reasonField}
          {error ? <Text variant="caption" className="text-danger">{error}</Text> : null}
        </ScrollView>
        <FooterBar inset={false}>
          {total$}
          <Button title={jobs.length > 1 ? t('add.review') : t('add.save')} loading={busy} onPress={() => (jobs.length > 1 ? setStep('summary') : once(submit))} />
        </FooterBar>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ═════ QUICK FORM ═════
  // The specialist as tags: the job's own, the ones used lately, me, the dealer; "+ غيرهم" opens the full list.
  const lately = visits.flatMap((v) => v.jobs.map((j) => j.specialist_key));
  // One "other" only: "+ غيرهم" (#75); the "other" tag shows only when it is this job's choice.
  const whoOptions = [...new Set([job.specialist, ...lately.slice(0, 6), 'self_diy', 'dealer_authorized_service_center'])].filter((k) => k !== 'other' || k === job.specialist).slice(0, 5);
  const isToday = date === today();
  const isYesterday = date === format(addDays(new Date(), -1), 'yyyy-MM-dd');
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader title={jobName(job)} sub={specialistName(job.specialist)} onBack={back} />
      {/* Keeps حفظ above the keyboard; Android is edge-to-edge, so the window no longer shrinks for it (BUG-025). */}
      <KeyboardAvoidingView className="flex-1" behavior="padding">
      <ScrollView className="flex-1" contentContainerClassName="gap-3 px-6 pb-6 pt-2" keyboardShouldPersistTaps="handled">
        <Field label={t('add.cost')} {...numField(job.cost, (v) => patch({ cost: v, detailed: false }), 'money')} value={shown(job.detailed ? String(jobTotal(job) || '') : job.cost)} editable={!job.detailed} />
        <Field label={t('add.labor')} {...numField(job.labor, (v) => patch({ labor: v }), 'money')} editable={!job.detailed} />
        {!job.detailed && num(job.labor) > num(job.cost) ? <Text variant="caption" className="px-1 text-muted">{t('add.laborAbove', { n: n(num(job.labor)) })}</Text> : null}
        <Card className="gap-2.5 p-3.5">
          <Text variant="caption" className="text-muted">{t('add.when')}</Text>
          <View className="flex-row flex-wrap gap-2">
            <Chip label={t('add.today')} selected={isToday} onPress={() => setDate(today())} />
            <Chip label={t('add.yesterday')} selected={isYesterday} onPress={() => setDate(format(addDays(new Date(), -1), 'yyyy-MM-dd'))} />
            <Chip label={isToday || isYesterday ? t('add.other') : format(parseISO(date), 'd MMM yyyy', { locale })} selected={!isToday && !isYesterday} onPress={chooseDate} />
          </View>
        </Card>
        <Card className="gap-2.5 p-3.5">
          <Text variant="caption" className="text-muted">{t('add.who')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {whoOptions.map((k) => <Chip key={k} label={specialistName(k)} selected={job.specialist === k} onPress={() => patch({ specialist: k })} />)}
            <Chip label={t('add.more')} icon={Plus} onPress={choosePerson} />
          </View>
        </Card>
        <Field label={`${t('add.odometer')} (${unit})`} {...numField(km, setKm)} />
        <Field label={t('add.workshop')} value={workshop} onChangeText={setWorkshop} maxLength={200} />
        <View className="flex-row flex-wrap gap-2 pt-1">
          <Chip label={t('add.details')} onPress={() => setStep('details')} />
          <Chip label={t('add.another')} icon={Plus} onPress={() => { setQ(''); setStep('find'); }} />
          {jobs.length > 1 ? <Chip label={t('add.remove')} onPress={() => { setJobs((js) => js.filter((_, i) => i !== at)); setAt(0); setStep(jobs.length > 2 ? 'summary' : 'find'); }} /> : null}
        </View>
        {reasonField}
        {error ? <Text variant="caption" className="text-danger">{error}</Text> : null}
      </ScrollView>
      <FooterBar inset={false}>
        <Button title={jobs.length > 1 ? t('add.review') : t('add.save')} loading={busy} onPress={() => (jobs.length > 1 ? setStep('summary') : once(submit))} />
      </FooterBar>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
