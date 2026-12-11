import { useRefresh } from '@/components/Refresh';
import { useLocalSearchParams } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { format, parseISO, subMonths } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { useState } from 'react';
import { Download } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { ErrorState } from '@/components/ErrorState';
import { toast } from '@/components/Toast';
import { openCapture } from '@/lib/reading';
import { PageHeader } from '@/components/PageHeader';
import { Button, Chip, FooterBar, Note, PressableScale, Text, ToggleRow } from '@/components/ui';
import { toCsv, toHtml, toJson, visitToExportLog, type ExportLabels, type ExportOptions } from '@/lib/export';
import { blockFeature, useEntitlements } from '@/lib/entitlements';
import { useCurrentVehicle, useProfile, useVehicles, vehicleName } from '@/lib/queries';
import { useAllVisits } from '@/lib/services';
import { shadows, useColors } from '@/lib/theme';

// Screen 27 — Export (decisions Q42); ar-light 27/تصدير السجل.png
type Format = 'pdf' | 'csv' | 'json';
const FORMATS = ['pdf', 'csv', 'json'] as const;
type Period = 'all' | 'year' | 'half';
const PERIODS = ['all', 'year', 'half'] as const;
const ROWS = ['costs', 'workshops', 'identifiers', 'notes'] as const;

export default function ExportScreen() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const refresh = useRefresh();
  // The car being exported: the one passed in (delete car, passport), else the current car (BUG-014/017).
  const { vehicleId } = useLocalSearchParams<{ vehicleId?: string }>();
  const current = useCurrentVehicle().vehicle;
  const vehicles = useVehicles();
  const [picked, setPicked] = useState(vehicleId);
  const vehicle = vehicles.data?.find((v) => v.id === picked) ?? current;
  const logs = useAllVisits(vehicle?.id);
  const currency = useProfile().data?.currency ?? 'EGP';
  const [fmt, setFmt] = useState<Format>('pdf');
  const [opts, setOpts] = useState<ExportOptions>({ costs: true, workshops: true, identifiers: false, notes: false });
  const [period, setPeriod] = useState<Period>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ent = useEntitlements().data;

  const empty = logs.isSuccess && logs.data.length === 0;
  const since = period === 'all' ? null : format(subMonths(new Date(), period === 'year' ? 12 : 6), 'yyyy-MM-dd');
  const inPeriod = (logs.data ?? []).filter((v) => !since || v.visit_date >= since);
  const emptyPeriod = !empty && logs.isSuccess && inPeriod.length === 0; // records exist, just none in this period (UX #147)
  const prepare = async () => {
    if (!vehicle || !logs.data || blockFeature(ent, 'export')) return;
    setBusy(true);
    setError(false);
    try {
      const rtl = i18n.language === 'ar';
      const k = (s: string) => t(`export.file.${s}`);
      const labels: ExportLabels = {
        title: k('title'), date: k('date'), service: k('service'), odometer: k('odometer'), cost: k('cost'), workshop: k('workshop'),
        receipt: k('receipt'), notes: k('notes'), status: k('status'), plate: k('plate'), vin: k('vin'), yes: k('attached'),
        // keep the {{n}} placeholder: lib/export fills it
        excluded: t('export.file.excluded', { n: '{{n}}', interpolation: { escapeValue: false } }), rtl,
      };
      const rows = inPeriod.map((v) => visitToExportLog(v, {
        arabic: rtl, currency, needsReview: k('unverified'), corrected: k('corrected'),
        date: (d) => (fmt === 'pdf' ? format(parseISO(d), 'd MMM yyyy', { locale: rtl ? ar : enUS }) : d),
      }));
      // The file names the car in the app's language (catalog names), like the rest of the app.
      const m = vehicle.car_models;
      const car = m?.car_makes ? { ...vehicle, make: m.car_makes[rtl ? 'name_ar' : 'name_en'], model: m[rtl ? 'name_ar' : 'name_en'] } : vehicle;
      const body = fmt === 'pdf' ? toHtml(car, rows, opts, labels) : fmt === 'csv' ? toCsv(car, rows, opts, labels) : toJson(car, rows, opts);
      const base = `Bestim_${car.make}_${car.model}_${new Date().toLocaleDateString('en-CA')}`.replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '');
      let uri: string;
      if (fmt === 'pdf') {
        // printToFileAsync names the file itself; copy it to the Q42 name.
        const printed = await Print.printToFileAsync({ html: body });
        const named = new File(Paths.cache, `${base}.pdf`);
        if (named.exists) named.delete();
        new File(printed.uri).copy(named);
        uri = named.uri;
      } else {
        const f = new File(Paths.cache, `${base}.${fmt}`);
        f.create({ overwrite: true });
        f.write(body);
        uri = f.uri;
      }
      await Sharing.shareAsync(uri, { mimeType: { pdf: 'application/pdf', csv: 'text/csv', json: 'application/json' }[fmt] });
      toast(t('export.ready'));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  if (logs.isError && !logs.data) return <ErrorState onRetry={logs.refetch} retrying={logs.isRefetching} />;
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
      <PageHeader title={t('export.header')} />
      <ScrollView refreshControl={refresh} className="flex-1" contentContainerClassName="px-6 pb-6 pt-2" showsVerticalScrollIndicator={false}>
        <Text variant="body" className="mx-1 text-muted">{t('export.intro')}</Text>
        {/* With 2+ cars, pick which one (Q176). */}
        {(vehicles.data?.length ?? 0) > 1 ? (
          <View className="mt-3 flex-row flex-wrap gap-[7px]">
            {vehicles.data!.map((v) => <Chip key={v.id} label={vehicleName(v)} selected={v.id === vehicle?.id} onPress={() => setPicked(v.id)} />)}
          </View>
        ) : null}
        <Text variant="body" className="mt-[18px] text-muted" style={{ fontSize: 14 }}>{t('export.format')}</Text>
        <View className="mt-2 flex-row gap-[9px]">
          {FORMATS.map((f) => (
            <PressableScale key={f} accessibilityRole="radio" accessibilityState={{ selected: fmt === f }} onPress={() => setFmt(f)} className="flex-1 rounded-[24px] bg-white p-3.5" style={{ boxShadow: fmt === f ? `0 0 0 2px ${c.ink}` : shadows.ring }}>
              <Text variant="number" style={{ fontSize: 22 }}>{f.toUpperCase()}</Text>
              <Text variant="caption" className="mt-0.5 text-muted" numberOfLines={2} style={{ fontSize: 12.5 }}>{t(`export.fmt.${f}`)}</Text>
            </PressableScale>
          ))}
        </View>
        <Text variant="body" className="mt-[18px] text-muted" style={{ fontSize: 14 }}>{t('export.period')}</Text>
        <View className="mt-2 flex-row flex-wrap gap-[7px]">
          {PERIODS.map((x) => <Chip key={x} label={t(`export.periods.${x}`)} selected={period === x} onPress={() => setPeriod(x)} />)}
        </View>
        <View className="mt-4 rounded-[24px] bg-white px-4 py-1" style={{ boxShadow: shadows.ring }}>
          <Text variant="caption" className="pt-3 text-muted">{t('export.includes')}</Text>
          {ROWS.map((r) => (
            <Row key={r} title={t(`export.${r}.title`)} subtitle={t(`export.${r}.sub`)} value={opts[r]} onChange={(v) => setOpts({ ...opts, [r]: v })} />
          ))}
        </View>
        <Text variant="caption" className="mx-1.5 mt-2 text-muted">{t('export.footnote')}</Text>
        {empty ? <Text variant="caption" className="mt-3 text-muted">{t('export.empty')}</Text> : null}
        {emptyPeriod ? <View className="mt-3"><Note tone="info" text={t('export.emptyPeriod')} /></View> : null}
        {error ? <View className="mt-3"><Note tone="warning" text={t('export.error')} /></View> : null}
      </ScrollView>
      <FooterBar>
        {empty ? (
          <Button title={t('history.emptyCta')} onPress={() => openCapture({ vehicleId: vehicle?.id })} />
        ) : (
          <Button title={t('export.now')} icon={<Download size={18} color={c.onbtn} />} loading={busy} disabled={!vehicle || !logs.isSuccess || emptyPeriod} onPress={prepare} />
        )}
      </FooterBar>
    </SafeAreaView>
  );
}

function Row({ title, subtitle, value, onChange }: { title: string; subtitle: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <ToggleRow value={value} onChange={onChange} label={title} className="min-h-[56px] gap-3 border-t border-line py-2.5">
      <View className="flex-1">
        <Text variant="body" style={{ fontSize: 14 }}>{title}</Text>
        <Text variant="caption" className="text-muted" style={{ fontSize: 12 }}>{subtitle}</Text>
      </View>
    </ToggleRow>
  );
}
