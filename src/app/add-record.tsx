import { onlineManager, useMutation, useQueryClient } from '@tanstack/react-query';
import { addDays, format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Camera, Check, Fuel, Mic, Pencil, Plus, Repeat, Search } from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { upgradeOnLimitError } from '@/lib/entitlements';

import { IosDatePicker, openDatePicker } from '@/components/DatePick';
import { PageHeader } from '@/components/PageHeader';
import { PartArt } from '@/components/PartArt';
import { Receipt } from '@/components/receipt/Receipt';
import { SystemPage } from '@/components/record/SystemPage';
import { toast, toastError } from '@/components/Toast';
import { BottomSheet, Button, Card, Chip, Field, FooterBar, Note, PressableScale, Progress, Text } from '@/components/ui';
import { useCatalog } from '@/lib/catalog';
import { searchCatalog, type CatalogJob, type CatalogPart, type Hit } from '@/lib/catalogSearch';
import { afterRecordSaved } from '@/lib/notifications';
import { useOnline } from '@/lib/online';
import { NUM_MAX, noAutofill, num, numField, shown } from '@/lib/numberInput';
import { systemArt } from '@/lib/partArt';
import { useOnce } from '@/lib/useOnce';
import { pickPhoto } from '@/lib/photo';
import { askForCar, openCapture } from '@/lib/reading';
import { useCarParts, useCurrentVehicle, useServiceJobMap, useServiceTypes, useVehicle, useVisit, vehicleName } from '@/lib/queries';
import { forgetSave, watchedSaves } from '@/lib/queryClient';
import { isFresh } from '@/lib/quickAdd';
import { refreshRecords } from '@/lib/removeRecord';
import { newLogId } from '@/lib/saveLog';
import { SAVE_VISIT_KEY, saveVisit, type SaveVisitInput } from '@/lib/saveVisit';
import { bilingual, useSpecialists, useVisits } from '@/lib/services';
import { readingCheck } from '@/lib/odometerFacts';
import { reportError } from '@/lib/monitoring';
import { pickOption, sheet, useAskBeforeLeaving, useEdited } from '@/lib/sheet';
import { buildJobs, fromVoiceCard, jobTotal, toDetailed, type DraftJob } from '@/lib/visitDraft';
import { useVoiceBatch } from '@/stores/voiceBatch';
import { useColors } from '@/lib/theme';

// Phase 6B "Service by hand" (record-flow.html m1–m8): one question per screen. 1 what (search, due now, repeat last visit, the 16
// systems → a system's jobs or its parts tree, picks collect in a dark tray) → 2 how much → 3 when + odometer → 4 who + where (+ more)
// → review as the receipt (tap a line to change it) → save, then the saved visit opens as its receipt with the "تم" stamp.
// Search runs on the phone (lib/catalog.ts), so it is instant and works offline; saving goes through save_visit and, offline, waits in the
// mutation queue. Opened with ?trackedId (a part's "Mark done"), ?jobId (Home's chips) or ?serviceTypeId (old links, through
// service_type_job_map) it starts on "how much" for that job. ?visitId edits that visit (free for 24 hours, then with a reason: Q149) and
// ?batch=<key> edits one voice card (Save writes back to the review list, not the database): both open on the review. ?notice = a voice fallback line.
type Step = 'what' | 'system' | 'amount' | 'when' | 'who' | 'review';
const ORDER: Step[] = ['what', 'system', 'amount', 'when', 'who', 'review'];
const NUMBER: Partial<Record<Step, number>> = { what: 1, system: 1, amount: 2, when: 3, who: 4 };
const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });
const today = () => format(new Date(), 'yyyy-MM-dd');
const ago = (i: number) => format(addDays(new Date(), -i), 'yyyy-MM-dd');
const key = () => Math.random().toString(36).slice(2);
const NOTICES = { micDenied: 'capture.micDenied', aiFailed: 'capture.batch.aiFailed', dailyLimit: 'capture.batch.dailyLimit' } as const;
const MONEY = ['cost', 'labor', 'partsAmt', 'consumables', 'chosen', 'detailed'];
const fits = (fuel: string | undefined, r: { fuel_types: string[] | null }) => !fuel || !r.fuel_types || r.fuel_types.includes(fuel);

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
  const { jobs: catJobs, parts: catParts, systems, load, ready } = useCatalog();
  const specialists = useSpecialists().data ?? [];
  const visits = useVisits(vehicleId).data ?? [];
  const oldTypes = useServiceTypes().data ?? [];
  const save = useMutation<string, Error, SaveVisitInput>({ mutationKey: SAVE_VISIT_KEY });

  const [step, setStep] = useState<Step>('what');
  const [adding, setAdding] = useState(false); // "+ add a line" on the review: Back from step 1 returns to the review (BUG-010)
  const [sys, setSys] = useState<number | null>(null); // the system open on 'system' (null = whole-car jobs)
  const [q, setQ] = useState('');
  const [jobs, setJobs] = useState<DraftJob[]>([]);
  const [lump, setLump] = useState(''); // "how much" with several jobs: the total typed at once, the first job takes what the others don't
  const [laborOpen, setLaborOpen] = useState(false);
  const [line, setLine] = useState<number | null>(null); // the review line open in the sheet
  const [date, setDate] = useState(today());
  const [km, setKm] = useState(car?.current_odometer ? String(car.current_odometer) : '');
  const [workshop, setWorkshop] = useState('');
  const [newPlace, setNewPlace] = useState(false);
  const [more, setMore] = useState(false);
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
  const unit = t(`vehicles.unit.${(car?.odometer_unit ?? 'km') as 'km'}`);

  useEffect(() => { load(); }, [load]);
  const jobById = useMemo(() => new Map(catJobs.map((j) => [j.id, j])), [catJobs]);
  const partById = useMemo(() => new Map(catParts.map((x) => [x.id, x])), [catParts]);
  const sysById = useMemo(() => new Map(systems.map((s) => [s.id, s])), [systems]);

  const nameOfJob = (id: string | null) => (id ? jobById.get(id) : undefined);
  const due = new Set(carParts.filter((x) => x.status.state !== 'ok' && x.jobTypeId).map((x) => x.jobTypeId!));
  const recent = new Map<string, number>();
  visits.slice(0, 20).forEach((v) => v.jobs.forEach((j) => j.job_type_id && recent.set(j.job_type_id, (recent.get(j.job_type_id) ?? 0) + 1)));
  const fuel = (car as { fuel_type?: string } | null)?.fuel_type;
  const hits = q.trim() ? searchCatalog(q, catJobs, catParts, fuel, { due, recent }) : [];
  const fitJobs = useMemo(() => catJobs.filter((j) => fits(fuel, j)), [catJobs, fuel]);
  const fitParts = useMemo(() => catParts.filter((x) => fits(fuel, x)), [catParts, fuel]);

  // ── pick jobs (each pick toggles; nothing changes step) ──
  const lastWorkshopFor = (jobTypeId?: string) => visits.find((v) => v.workshop_name && v.jobs.some((j) => j.job_type_id === jobTypeId))?.workshop_name ?? '';
  const startJob = (d: Pick<DraftJob, 'jobTypeId' | 'customName' | 'nameEn' | 'nameAr' | 'specialist'> & Partial<DraftJob>) => {
    const next: DraftJob = { key: key(), cost: '', detailed: false, labor: '', partsAmt: '', consumables: '', chosen: [], ...d };
    setJobs((js) => [...js, next]);
    if (!workshop) setWorkshop(lastWorkshopFor(d.jobTypeId));
  };
  const partOf = (j: DraftJob) => (!j.jobTypeId && j.chosen.length === 1 ? j.chosen[0].id : undefined);
  const picked = (kind: 'job' | 'part', id: string) => jobs.some((j) => (kind === 'job' ? j.jobTypeId === id : partOf(j) === id));
  const drop = (kind: 'job' | 'part', id: string) => setJobs((js) => js.filter((j) => (kind === 'job' ? j.jobTypeId !== id : partOf(j) !== id)));
  const fromJob = (j: CatalogJob) => startJob({ jobTypeId: j.id, nameEn: j.name_en, nameAr: j.name_ar, specialist: j.specialist_key });
  const fromPart = (x: CatalogPart) => startJob({ customName: arabic ? x.name_ar : x.name_en, nameEn: x.name_en, nameAr: x.name_ar, specialist: 'other', chosen: [{ id: x.id, name_en: x.name_en, name_ar: x.name_ar }] });
  const fromCustom = (name: string) => startJob({ customName: name, nameEn: name, nameAr: name, specialist: 'other' });
  const toggleJob = (j: CatalogJob) => (picked('job', j.id) ? drop('job', j.id) : fromJob(j));
  const togglePart = (x: CatalogPart) => (picked('part', x.id) ? drop('part', x.id) : fromPart(x));
  const pick = (h: Hit) => (h.kind === 'job' ? toggleJob(h.row) : togglePart(h.row));
  const typeOther = () => pickOption({ title: t('flow.otherTitle'), options: [], allowCustom: true, onPick: ({ label }) => label.trim() && fromCustom(label.trim()) });

  /* eslint-disable react-hooks/set-state-in-effect */
  // Where the flow starts: a saved visit or a voice card (on the review), a part ("Mark done") or an old service type link (on "how much").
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
      setStep('review');
    } else if (card?.kind === 'maintenance') {
      if (!jobMap || !oldTypes.length) return;
      setJobs(card.jobs ?? [fromVoiceCard(card, key(), oldTypes, jobMap, catJobs)]);
      setDate(card.date ?? today());
      setKm(s(card.odometer));
      setWorkshop(card.location);
      setNotes(card.notes);
      setPhotoUri(card.photoUri);
      setStep('review');
    } else if (p.trackedId) {
      const part = carParts.find((x) => x.id === p.trackedId);
      if (!part) return;
      const j = jobById.get(part.jobTypeId ?? '');
      if (j) { fromJob(j); setStep('amount'); } else setQ(arabic ? part.name_ar : part.name_en);
    } else if (p.jobId) {
      const j = jobById.get(p.jobId);
      if (j) { fromJob(j); setStep('amount'); }
    } else if (p.serviceTypeId) {
      if (!jobMap || !oldTypes.length) return;
      const j = jobById.get(jobMap[p.serviceTypeId] ?? '');
      const st = oldTypes.find((x) => x.id === p.serviceTypeId);
      if (j) { fromJob(j); setStep('amount'); } else if (st) setQ(arabic ? st.name_ar : st.name_en);
    }
    setFilled(true);
  }, [filled, ready, saved, card, carParts, jobMap, oldTypes, jobById, p.visitId, p.trackedId, p.jobId, p.serviceTypeId, arabic, catJobs]); // eslint-disable-line react-hooks/exhaustive-deps
  /* eslint-enable react-hooks/set-state-in-effect */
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
    setWorkshop(v.workshop_name ?? '');
    setStep('review');
  };

  // Touching a cost drops a saved job's own lines: they are rebuilt from the form.
  const total = jobs.reduce((s, j) => s + jobTotal(j), 0);
  // A key that would take the visit total past what the database holds (labour + parts + consumables add up) is ignored, like one past a field's own limit.
  const patch = (i: number, d: Partial<DraftJob>) => {
    const job = jobs[i];
    const money = MONEY.some((k) => k in d);
    if (money && job && total - jobTotal(job) + jobTotal({ ...job, ...d }) > NUM_MAX.money) return;
    setJobs((js) => js.map((j, x) => (x === i ? { ...j, ...d, ...(money ? { items: undefined } : {}) } : j)));
  };
  // Several jobs: the big number is the visit total; the first job takes what the other lines don't.
  const split = (big: string, js: DraftJob[]) => js.map((j, i) => (i ? j : { ...j, cost: String(Math.max(0, num(big) - js.slice(1).reduce((s, x) => s + jobTotal(x), 0))), detailed: false, items: undefined }));
  const setBig = (v: string) => (jobs.length === 1 ? patch(0, { cost: v, detailed: false }) : (setLump(v), setJobs((js) => split(v, js))));
  const setRow = (i: number, v: string) => {
    if (i === 0) setLump('');
    setJobs((js) => { const next = js.map((j, x) => (x === i ? { ...j, cost: v, detailed: false, items: undefined } : j)); return lump && i ? split(lump, next) : next; });
  };
  const specialistName = (k: string) => { const s = specialists.find((x) => x.key === k); return s ? bilingual(s, arabic) : k; };
  const jobName = (j: DraftJob) => (arabic ? j.nameAr : j.nameEn);
  const setWho = (k: string) => setJobs((js) => js.map((j) => ({ ...j, specialist: k })));
  const choosePerson = () =>
    pickOption({ title: t('add.specialist'), options: specialists.map((s) => ({ id: s.key, label: bilingual(s, arabic), also: bilingual({ name_en: s.name_ar, name_ar: s.name_en }, arabic) })), allowCustom: false, onPick: ({ id }) => id && setWho(id) });
  // Q188 (BUG-012): the phone's calendar, any past day, like an expense; a build without the module keeps the 60-day list.
  const [calendar, setCalendar] = useState(false);
  const chooseDate = () => {
    const how = openDatePicker(date, setDate);
    if (how === 'inline') return setCalendar(!calendar);
    if (how) return;
    pickOption({
      title: t('add.date'),
      options: Array.from({ length: 60 }, (_, i) => { const d = addDays(new Date(), -i); return { id: format(d, 'yyyy-MM-dd'), label: format(d, 'EEEE d MMMM', { locale }) }; }),
      allowCustom: false,
      onPick: ({ id }) => id && setDate(id),
    });
  };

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
    const queued = (photoLeft: boolean) => {
      toast(photoLeft ? `${t('add.savedOffline')} ${t('toast.photoOffline')}` : t('add.savedOffline'));
      pass();
      router.back();
    };
    try {
      if (!online) {
        save.mutate(input); // paused until the connection is back, kept across restarts
        queued(!!photoUri);
      } else {
        watchedSaves.add(input);
        // BUG-062: the connection dropping mid-save pauses the mutation until it's back; then it's a queued save like offline,
        // not a spinner: say so and leave (Timeline shows it waiting; a later failure toasts there).
        const id = await new Promise<string | null>((resolve, reject) => {
          const off = onlineManager.subscribe((on) => { if (!on) { off(); resolve(null); } });
          save.mutateAsync(input).then((x) => { off(); resolve(x); }, (e) => { off(); reject(e); });
        });
        if (id == null) {
          watchedSaves.delete(input);
          queued(false);
        } else {
          pass();
          // The saved visit opens as its receipt and the "تم" stamp lands (no Undo toast: the visit page has delete).
          router.replace({ pathname: '/visit/[id]', params: { id, stamp: '1' } });
        }
      }
      afterRecordSaved(); // Q151 (BUG-027): the first saved record, online or queued, asks for reminders once
    } catch (e) {
      forgetSave(input); // the error is on this form; it shouldn't also wait on Timeline
      setBusy(false);
      if (upgradeOnLimitError(e, 'max_logs')) return; // L-04: the Pro offer instead of "couldn't save"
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
      reportError(e, 'edit-visit'); // R4-B-03: cause unknown, so keep the real error
      setError(t('add.failed'));
    }
  };

  // Q167 (#33): one way back, one step at a time; leaving from step 1 asks first when something was typed. A visit or voice card being
  // edited opens on the review, so Back there leaves; a line added from the review comes back to it (BUG-010).
  const leaves = (step === 'what' && !adding) || (step === 'review' && (!!p.visitId || !!card));
  const back = () => (leaves ? router.back() : setStep(step === 'what' ? 'review' : step === 'amount' ? 'what' : ORDER[ORDER.indexOf(step) - 1]));
  // Android Back follows the same steps as the top arrow; when it leaves, the default pop runs (and asks first when needed).
  useFocusEffect(
    useCallback(() => {
      if (leaves) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [leaves, step]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  const nextStep = () => setStep(ORDER[ORDER.indexOf(step) + 1]);

  // ═════ the steps ═════
  const tray = jobs.length ? (
    <PressableScale accessibilityRole="button" onPress={() => setStep('amount')} className="min-h-[56px] flex-row items-center gap-3 rounded-2xl bg-panel px-5">
      <Text variant="label" className="flex-1 text-onpanel">{t('flow.picked', { n: jobs.length })}</Text>
      <Text variant="label" className="text-onpanel">{t('flow.next')} {i18n.dir() === 'rtl' ? '‹' : '›'}</Text>
    </PressableScale>
  ) : null;
  const ask = (s: string) => <Text variant="title-m" className="pt-1">{s}</Text>;
  const row = (h: Hit) => {
    const on = picked(h.kind === 'job' ? 'job' : 'part', h.row.id);
    return (
      <Card key={`${h.kind}-${h.row.id}`} onPress={() => pick(h)} accessibilityState={{ checked: on }} className="flex-row items-center gap-3 px-4 py-3">
        <View className="flex-1">
          <Text variant="label" numberOfLines={2}>{bilingual(h.row, arabic)}</Text>
          <Text variant="caption" className="text-muted" numberOfLines={1}>{h.alias ? `${bilingual({ name_en: h.row.name_ar, name_ar: h.row.name_en }, arabic)} · ${h.alias}` : bilingual({ name_en: h.row.name_ar, name_ar: h.row.name_en }, arabic)}</Text>
        </View>
        {on ? <Check size={18} color={c.ink} /> : null}
      </Card>
    );
  };
  const tile = (k: string, art: number, title: string, sub: string, onPress: () => void) => (
    <Card key={k} onPress={onPress} className="w-[31.5%] items-center gap-1 px-2 py-3">
      <Image accessible={false} source={art} contentFit="contain" style={{ width: 48, height: 48 }} />
      <Text variant="caption" className="text-center font-medium" numberOfLines={3}>{title}</Text>
      <Text variant="tag" className="text-center text-muted" numberOfLines={2}>{sub}</Text>
    </Card>
  );

  let body: ReactNode = null;
  let footer: ReactNode = null;
  let title = t('add.title');
  if (step === 'what') {
    const dueParts = carParts.filter((x) => x.status.state !== 'ok' && x.jobTypeId && jobById.has(x.jobTypeId)).slice(0, 6);
    const count = (id: number | null) => fitJobs.filter((j) => j.system_id === id).length;
    footer = tray;
    body = (
      <>
        {p.notice && NOTICES[p.notice] ? <Note tone="info" text={t(NOTICES[p.notice])} /> : null}
        {!online ? <Text variant="caption" className="text-muted">{t('add.offline')}</Text> : null}
        {ask(t('flow.question'))}
        {/* No autoFocus: the keyboard waits for a tap on the box, so the shortcuts below stay in view (SC-18.a). */}
        <View className="min-h-[48px] flex-row items-center gap-2 rounded-input bg-white px-4">
          <Search size={18} color={c.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('flow.search', { parts: n(fitParts.length), jobs: n(fitJobs.length) })} placeholderTextColor={c.muted} autoCorrect={false} returnKeyType="search" accessibilityLabel={t('add.search')} className="flex-1 py-3 text-ink" style={{ fontSize: 15, textAlign: arabic ? 'right' : 'left', fontFamily: arabic ? 'Tajawal_500Medium' : 'Poppins_500Medium' }} />
        </View>
        {q.trim() ? (
          <>
            {hits.filter((h) => h.kind === 'job').length ? <View className="gap-2"><Text variant="caption" className="px-1 text-muted">{t('services.kindJob')}</Text>{hits.filter((h) => h.kind === 'job').map(row)}</View> : null}
            {hits.filter((h) => h.kind === 'item').length ? <View className="gap-2"><Text variant="caption" className="px-1 text-muted">{t('services.kindPart')}</Text>{hits.filter((h) => h.kind === 'item').map(row)}</View> : null}
            {hits.length === 0 ? <Text variant="caption" className="px-1 text-muted">{t('services.noResult')}</Text> : null}
            {hits.length === 0 ? <Card tone="amber" onPress={() => { fromCustom(q.trim()); setQ(''); }} className="flex-row items-center gap-2 px-4 py-3"><Plus size={18} color={c.ink} /><Text variant="label" className="flex-1">{t('services.custom', { q: q.trim() })}</Text></Card> : null}
          </>
        ) : (
          <>
            {dueParts.length ? (
              <View className="gap-2">
                <Text variant="caption" className="px-1 text-muted">{t('flow.dueNow')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2.5 px-1 py-1">
                  {dueParts.map((x) => {
                    const late = x.status.state === 'overdue';
                    const on = picked('job', x.jobTypeId!);
                    return (
                      <Card key={x.id} tone={late ? 'blush' : 'amber'} onPress={() => toggleJob(jobById.get(x.jobTypeId!)!)} accessibilityState={{ checked: on }} className={`w-[132px] gap-1 p-3 ${on ? 'border-2 border-ink' : ''}`}>
                        <PartArt nameEn={x.art} size={48} state={late ? 'late' : 'soon'} />
                        <Text variant="caption" className="font-medium" numberOfLines={2}>{bilingual(x, arabic)}</Text>
                        <Text variant="tag" className={late ? 'text-danger' : 'text-muted'}>{late ? t('flow.late') : t('flow.soon')}</Text>
                      </Card>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
            {visits[0] ? (
              <Card onPress={repeatLast} className="flex-row items-center gap-3 px-4 py-3">
                <Repeat size={18} color={c.ink} />
                <View className="flex-1">
                  <Text variant="label">{t('add.repeat')}</Text>
                  <Text variant="caption" className="text-muted" numberOfLines={1}>{format(parseISO(visits[0].visit_date), 'd MMM', { locale })} · {visits[0].jobs.map((j) => { const x = nameOfJob(j.job_type_id); return x ? bilingual(x, arabic) : (j.custom_name ?? ''); }).join('، ')}</Text>
                </View>
              </Card>
            ) : null}
            <Text variant="caption" className="px-1 text-muted">{t('flow.pickSystem')}</Text>
            <View className="flex-row flex-wrap justify-between gap-y-2.5">
              {systems.filter((s) => count(s.id)).map((s) => tile(String(s.id), systemArt(s.id), bilingual(s, arabic), t('flow.jobsCount', { n: count(s.id) }), () => { setSys(s.id); setStep('system'); }))}
              {count(null) ? tile('whole', systemArt(null), t('flow.wholeCar'), t('flow.jobsCount', { n: count(null) }), () => { setSys(null); setStep('system'); }) : null}
              {tile('other', systemArt(-1), t('flow.somethingElse'), t('flow.typeIt'), typeOther)}
            </View>
          </>
        )}
        <View className="flex-row flex-wrap gap-x-4">
          <PressableScale accessibilityRole="button" onPress={() => openCapture({ vehicleId })} className="min-h-[48px] flex-row items-center gap-2 px-1 py-2">
            <Mic size={16} color={c.muted} /><Text variant="caption" className="text-ink">{t('flow.voice')}</Text>
          </PressableScale>
          <PressableScale accessibilityRole="button" onPress={() => router.replace('/capture')} className="min-h-[48px] flex-row items-center gap-2 px-1 py-2">
            <Fuel size={16} color={c.muted} /><Text variant="caption" className="text-ink">{t('add.runningCost')}</Text>
          </PressableScale>
        </View>
      </>
    );
  } else if (step === 'system') {
    const name = sys == null ? t('flow.wholeCar') : bilingual(sysById.get(sys) ?? { name_en: '', name_ar: '' }, arabic);
    title = name;
    footer = tray;
    body = <SystemPage systemId={sys} name={name} jobs={fitJobs.filter((j) => j.system_id === sys)} parts={sys == null ? [] : fitParts.filter((x) => x.system_id === sys)} picked={picked} onJob={toggleJob} onPart={togglePart} />;
  } else if (step === 'amount') {
    const big = jobs.length === 1 ? (jobs[0]?.cost ?? '') : lump || (total ? String(total) : '');
    footer = <Button title={t('flow.next')} onPress={nextStep} />;
    body = (
      <>
        {ask(t('flow.howMuch'))}
        <View className="flex-row items-baseline justify-center gap-2 py-4" style={{ direction: 'ltr' }}>
          <TextInput {...numField(big, setBig, 'money')} autoFocus placeholder="0" placeholderTextColor={c.muted} accessibilityLabel={t('flow.howMuch')} className="text-ink" style={{ fontSize: big.length > 6 ? 34 : 52, fontFamily: 'Poppins_300Light', minWidth: 80, maxWidth: '80%', textAlign: 'center' }} />
          <Text variant="heading" className="text-muted">{t('expenses.currency')}</Text>
        </View>
        {jobs.length > 1 ? (
          <Card className="gap-1 px-4 py-2">
            <Text variant="caption" className="py-1 text-muted">{t('flow.split')}</Text>
            {jobs.map((j, i) => (
              <View key={j.key} className="min-h-[48px] flex-row items-center gap-3">
                <Text variant="body-sm" className="flex-1" numberOfLines={1}>{jobName(j)}</Text>
                <TextInput {...numField(j.detailed ? String(jobTotal(j) || '') : j.cost, (v) => setRow(i, v), 'money')} editable={!j.detailed} placeholder="0" placeholderTextColor={c.muted} accessibilityLabel={jobName(j)} className="min-h-[44px] w-28 rounded-xl bg-paper px-3 text-ink" style={{ textAlign: 'center', fontFamily: 'Poppins_500Medium' }} />
              </View>
            ))}
          </Card>
        ) : jobs[0] && (laborOpen || jobs[0].labor) ? (
          <>
            {/* R3-002: the labour box takes the keyboard when it opens, otherwise the amount keeps it and typing lands in the total. */}
            <Field label={t('flow.ofLabor')} {...numField(jobs[0].labor, (v) => patch(0, { labor: v }), 'money')} editable={!jobs[0].detailed} autoFocus={laborOpen && !jobs[0].labor} />
            {/* BUG-004: labour above the amount makes the total (Q146 quick form); say so here, not only in the review's line sheet. */}
            {!jobs[0].detailed && num(jobs[0].labor) > num(jobs[0].cost) ? <Text variant="caption" className="px-1 text-muted">{t('add.laborAbove', { n: n(num(jobs[0].labor)) })}</Text> : null}
          </>
        ) : (
          <Chip label={t('flow.ofLabor')} icon={Plus} onPress={() => setLaborOpen(true)} />
        )}
        <PressableScale accessibilityRole="button" onPress={() => setStep('when')} className="min-h-[48px] items-center justify-center">
          <Text variant="caption" className="text-muted">{t('flow.skip')}</Text>
        </PressableScale>
      </>
    );
  } else if (step === 'when') {
    const days = [0, 1, 2].map((i) => ago(i));
    const picked3 = days.includes(date);
    // The database's reading rules, said here rather than at Save (BUG-011) or only as a review tag afterwards (BUG-044).
    const checkReading = () => {
      const odd = !saved && car && km.trim() ? readingCheck(num(km), date, today(), car, visits) : null;
      const value = { value: shown(km), unit };
      if (odd === 'lower') return sheet(t('add.lowerReading'), t('add.lowerReadingBody', { value: car!.current_odometer.toLocaleString('en-US'), unit }), [{ text: t('add.fixReading'), style: 'cancel' }]);
      if (odd === 'odd') return sheet(t('add.oddTitle'), t('add.oddBody', value), [{ text: t('add.oddGo'), onPress: nextStep }, { text: t('add.fixReading'), style: 'cancel' }]);
      nextStep();
    };
    footer = <Button title={t('flow.next')} onPress={checkReading} />;
    body = (
      <>
        {ask(t('flow.when'))}
        <View className="flex-row gap-2">
          {days.map((d, i) => (
            <Card key={d} onPress={() => setDate(d)} accessibilityState={{ selected: date === d }} className={`flex-1 items-center gap-0.5 py-3 ${date === d ? 'border-2 border-ink' : ''}`}>
              <Text variant="title-m">{format(parseISO(d), 'd')}</Text>
              <Text variant="tag" className="text-muted" numberOfLines={1}>{i === 0 ? t('add.today') : i === 1 ? t('add.yesterday') : format(parseISO(d), 'EEEE', { locale })}</Text>
            </Card>
          ))}
          <Card onPress={chooseDate} accessibilityState={{ selected: !picked3 }} className={`flex-1 items-center gap-0.5 py-3 ${!picked3 ? 'border-2 border-ink' : ''}`}>
            <CalendarDays size={22} color={c.ink} />
            <Text variant="tag" className="text-muted" numberOfLines={1}>{picked3 ? t('add.other') : format(parseISO(date), 'd MMM', { locale })}</Text>
          </Card>
        </View>
        {calendar && Platform.OS === 'ios' ? <IosDatePicker date={date} onChange={(d) => { setDate(d); setCalendar(false); }} /> : null}
        <View className="gap-1 rounded-tile bg-panel px-5 py-4">
          <Text variant="caption" className="text-onpanel opacity-70">{t('flow.odometerThen')}</Text>
          <View className="flex-row items-center gap-2" style={{ direction: 'ltr' }}>
            <TextInput {...numField(km, setKm)} accessibilityLabel={`${t('add.odometer')} (${unit})`} className="flex-1 text-onpanel" style={{ fontSize: 40, fontFamily: 'Poppins_300Light', color: c.onpanel }} />
            <Text variant="body" className="text-onpanel">{unit}</Text>
            <Pencil size={16} color={c.onpanel} />
          </View>
          <Text variant="tag" className="text-onpanel opacity-70">{t('flow.tapToChange')}</Text>
        </View>
      </>
    );
  } else if (step === 'who') {
    // The specialist as tags: the jobs' own, the ones used lately, me, the dealer; "+ غيرهم" opens the full list. Picking one sets it for every job.
    const lately = visits.flatMap((v) => v.jobs.map((j) => j.specialist_key));
    const whoOptions = [...new Set([...jobs.map((j) => j.specialist), ...lately.slice(0, 6), 'self_diy', 'dealer_authorized_service_center'])].filter((k) => k !== 'other' || jobs.some((j) => j.specialist === k)).slice(0, 5);
    const seen = new Map<string, string>(); // this car's workshops, most recent first, with their last visit
    visits.forEach((v) => { const w = v.workshop_name?.trim(); if (w && !seen.has(w)) seen.set(w, v.visit_date); });
    const places = [...seen].slice(0, 4);
    const known = places.some(([w]) => w === workshop.trim());
    footer = <Button title={t('flow.reviewBtn')} onPress={nextStep} />;
    body = (
      <>
        {ask(t('flow.who'))}
        <View className="flex-row flex-wrap gap-2">
          {whoOptions.map((k) => <Chip key={k} label={specialistName(k)} selected={jobs.length > 0 && jobs.every((j) => j.specialist === k)} onPress={() => setWho(k)} />)}
          <Chip label={t('add.more')} icon={Plus} onPress={choosePerson} />
        </View>
        {places.map(([w, d]) => (
          <Card key={w} onPress={() => { setWorkshop(w); setNewPlace(false); }} accessibilityState={{ selected: workshop.trim() === w }} className={`flex-row items-center gap-3 px-4 py-3 ${workshop.trim() === w ? 'border-2 border-ink' : ''}`}>
            <View className="h-10 w-10 items-center justify-center rounded-full bg-paper"><Text variant="label">{w.slice(0, 1)}</Text></View>
            <View className="flex-1">
              <Text variant="label" numberOfLines={1}>{w}</Text>
              <Text variant="caption" className="text-muted">{t('flow.lastTime', { date: format(parseISO(d), 'd MMM yyyy', { locale }) })}</Text>
            </View>
          </Card>
        ))}
        {newPlace || (workshop && !known) ? (
          <Field label={t('add.workshop')} value={workshop} onChangeText={setWorkshop} maxLength={200} autoFocus={newPlace} />
        ) : (
          <Chip label={t('flow.newPlace')} icon={Plus} onPress={() => { setWorkshop(''); setNewPlace(true); }} />
        )}
        {more ? (
          <>
            <Field label={t('add.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} error={phone.length >= 30 ? t('add.phoneMax', { n: 30 }) : undefined} {...noAutofill} />
            <Field label={t('add.notes')} value={notes} onChangeText={setNotes} multiline maxLength={2000} />
            <Chip icon={Camera} label={photoUri ? t('add.receiptDone') : t('add.receipt')} selected={!!photoUri} onPress={async () => { if (!onlineManager.isOnline()) return toastError(t('add.photoNeedsNet')); /* R3-022 */ const u = await pickPhoto(); if (u) setPhotoUri(u); }} />
            {jobs.map((job, i) => {
              const suggested = (nameOfJob(job.jobTypeId ?? null)?.suggested_items ?? []).map((id) => partById.get(id)).filter(Boolean) as CatalogPart[];
              const d = toDetailed(job); // the fields show the total split; touching one keeps it (BUG-004)
              return (
                <Card key={job.key} className="gap-3 p-3.5">
                  <Text variant="label" numberOfLines={1}>{jobName(job)}</Text>
                  <Field label={t('services.labor')} {...numField(d.labor, (v) => patch(i, { ...d, labor: v }), 'money')} />
                  <Field label={t('services.parts')} {...numField(d.partsAmt, (v) => patch(i, { ...d, partsAmt: v }), 'money')} />
                  <Field label={t('services.consumables')} {...numField(d.consumables, (v) => patch(i, { ...d, consumables: v }), 'money')} />
                  {suggested.length ? (
                    <View className="gap-2">
                      <Text variant="caption" className="px-1 text-muted">{t('add.suggested')}</Text>
                      <View className="flex-row flex-wrap gap-2">
                        {suggested.map((s) => {
                          const on = job.chosen.some((x) => x.id === s.id);
                          return <Chip key={s.id} label={bilingual(s, arabic)} selected={on} onPress={() => patch(i, { ...d, chosen: on ? job.chosen.filter((x) => x.id !== s.id) : [...job.chosen, { id: s.id, name_en: s.name_en, name_ar: s.name_ar }] })} />;
                        })}
                      </View>
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </>
        ) : (
          <Chip label={t('flow.more')} icon={Plus} onPress={() => setMore(true)} />
        )}
      </>
    );
  } else {
    title = t('flow.reviewTitle');
    const art = (j: DraftJob) => {
      const sid = j.jobTypeId ? nameOfJob(j.jobTypeId)?.system_id : partById.get(partOf(j) ?? '')?.system_id;
      return { art: j.jobTypeId || partOf(j) ? systemArt(sid) : systemArt(-1), sub: sid != null ? bilingual(sysById.get(sid) ?? { name_en: '', name_ar: '' }, arabic) : undefined };
    };
    footer = (
      <>
        {reasonMode ? (
          <>
            <Field label={t('capture.quick.why')} value={reason} onChangeText={setReason} multiline />
            <Text variant="caption" className="text-muted">{t('capture.quick.originalStays')}</Text>
          </>
        ) : null}
        {error ? <Text variant="caption" className="text-danger">{error}</Text> : null}
        <Button title={t('add.save')} loading={busy} disabled={!jobs.length} onPress={() => once(submit)} />
      </>
    );
    body = (
      <Receipt
        title={workshop.trim() || (jobs[0] ? jobName(jobs[0]) : '')}
        subtitle={jobs[0] ? specialistName(jobs[0].specialist) : undefined}
        refNo={car ? vehicleName(car) : undefined}
        meta={[
          { label: t('add.date'), value: format(parseISO(date), 'd MMMM yyyy', { locale }) },
          ...(km.trim() ? [{ label: t('add.odometer'), value: `${shown(km)} ${unit}`, ltr: true }] : []),
          ...(notes.trim() ? [{ label: t('add.notes'), value: notes.trim() }] : []), // UX-10: the notes are checked here too
        ]}
        // UX-01: a skipped amount shows no price on the review, not "0 EGP".
        lines={jobs.map((j, i) => ({ key: j.key, name: jobName(j), amount: jobTotal(j) || null, ...art(j), onPress: () => setLine(i) }))}
        onAdd={() => { setQ(''); setAdding(true); setStep('what'); }}
        total={total || null}
      />
    );
  }

  const number = NUMBER[step];
  const open = line != null ? jobs[line] : undefined;
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      {/* iOS page sheet: a black backdrop shows above it (P8-I15) */}
      {Platform.OS === 'ios' ? <StatusBar style="light" /> : null}
      <PageHeader title={title} onBack={back} />
      {/* Keeps the footer above the keyboard; Android is edge-to-edge, so the window no longer shrinks for it (BUG-025). */}
      <KeyboardAvoidingView className="flex-1" behavior="padding">
        {number ? (
          <View className="gap-1.5 px-6 pb-1">
            <Progress value={number / 4} />
            <Text variant="tag" className="text-muted">{t('flow.stepOf', { n: number })}</Text>
          </View>
        ) : null}
        <ScrollView showsVerticalScrollIndicator={false} className="flex-1" contentContainerClassName="gap-4 px-6 pb-8 pt-2" keyboardShouldPersistTaps="handled">{body}</ScrollView>
        {footer ? <FooterBar inset={false}>{footer}</FooterBar> : null}
      </KeyboardAvoidingView>
      <BottomSheet open={!!open} onClose={() => setLine(null)}>
        {open && line != null ? (
          <>
            <Text variant="heading" numberOfLines={2}>{jobName(open)}</Text>
            <Field label={t('flow.amount')} {...numField(open.cost, (v) => patch(line, { cost: v, detailed: false }), 'money')} value={shown(open.detailed ? String(jobTotal(open) || '') : open.cost)} editable={!open.detailed} />
            <Field label={t('flow.ofLabor')} {...numField(open.labor, (v) => patch(line, { labor: v }), 'money')} editable={!open.detailed} />
            {!open.detailed && num(open.labor) > num(open.cost) ? <Text variant="caption" className="px-1 text-muted">{t('add.laborAbove', { n: n(num(open.labor)) })}</Text> : null}
            <View className="flex-row gap-3">
              <Button className="flex-1" title={t('flow.removeLine')} variant="soft" onPress={() => { const left = jobs.length - 1; setJobs((js) => js.filter((_, i) => i !== line)); setLine(null); setLump(''); if (!left) setStep('what'); }} />
              <Button className="flex-1" title={t('flow.done')} onPress={() => setLine(null)} />
            </View>
          </>
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  );
}
