import { Image } from 'expo-image';
import { Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Card, Chip, PressableScale, Segment, Text } from '@/components/ui';
import type { CatalogJob, CatalogPart } from '@/lib/catalogSearch';
import { systemArt } from '@/lib/partArt';
import { useColors } from '@/lib/theme';

// Inside one system (Phase 6B record flow, screens m2/m3): its jobs (tracked first, multi-select), or its parts as a tree:
// sub-system (accordion) → group → parts as chips. Picks go to the tray on the screen; nothing here moves to another step.
type Props = {
  systemId: number | null;
  name: string;
  jobs: CatalogJob[];
  parts: CatalogPart[];
  picked: (kind: 'job' | 'part', id: string) => boolean;
  onJob: (j: CatalogJob) => void;
  onPart: (p: CatalogPart) => void;
};

/** Rows grouped by a key, first-seen order kept. */
const groupBy = <T,>(rows: T[], k: (r: T) => string) => {
  const m = new Map<string, T[]>();
  rows.forEach((r) => m.set(k(r), [...(m.get(k(r)) ?? []), r]));
  return [...m.entries()];
};

export function SystemPage({ systemId, name, jobs, parts, picked, onJob, onPart }: Props) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const ar = i18n.language === 'ar';
  const [tab, setTab] = useState<'jobs' | 'parts'>('jobs');
  const [open, setOpen] = useState<string | null>(null);
  const label = (r: { name_en: string; name_ar: string }) => (ar ? r.name_ar : r.name_en);
  const sub = (p: CatalogPart) => (ar ? p.subsystem_ar || p.subsystem : p.subsystem) || t('flow.otherParts');
  const grp = (p: CatalogPart) => (ar ? p.group_ar || p.group_name : p.group_name) || '';
  const sorted = [...jobs].sort((a, b) => Number(b.tracked) - Number(a.tracked));

  return (
    <View className="gap-4">
      <View className="flex-row items-center gap-3">
        <Image accessible={false} source={systemArt(systemId)} contentFit="contain" style={{ width: 64, height: 64 }} />
        <View className="flex-1">
          <Text variant="title-m">{name}</Text>
          <Text variant="caption" className="text-muted">{t('flow.jobsCount', { n: jobs.length })} · {t('flow.partsCount', { n: parts.length })}</Text>
          {tab === 'parts' && open ? <Text variant="tag" className="text-muted" numberOfLines={1}>{name} › {open}</Text> : null}
        </View>
      </View>
      {parts.length ? <Segment value={tab} onChange={setTab} options={[{ value: 'jobs', label: t('flow.tabJobs') }, { value: 'parts', label: t('flow.tabParts') }]} /> : null}
      {tab === 'jobs'
        ? sorted.map((j) => {
            const on = picked('job', j.id);
            return (
              <Card key={j.id} onPress={() => onJob(j)} accessibilityState={{ checked: on }} className="min-h-[56px] flex-row items-center gap-3 px-4 py-3">
                <View className={`h-6 w-6 items-center justify-center rounded-md ${on ? 'bg-ink' : 'border border-tick'}`}>{on ? <Check size={16} color={c.paper} /> : null}</View>
                <Text variant="body-sm" className="flex-1" numberOfLines={2}>{label(j)}</Text>
                {j.tracked ? <Text variant="tag" className="rounded-full bg-mint px-2 py-0.5 text-ink">{t('flow.reminds')}</Text> : null}
              </Card>
            );
          })
        : groupBy(parts, sub).map(([s, rows]) => {
            const isOpen = open === s;
            const Chev = isOpen ? ChevronUp : ChevronDown;
            return (
              <Card key={s} className="gap-3 p-0">
                <PressableScale accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setOpen(isOpen ? null : s)} className="min-h-[56px] flex-row items-center gap-3 px-4">
                  <View className="flex-1">
                    <Text variant="label" numberOfLines={2}>{s}</Text>
                    <Text variant="caption" className="text-muted">{t('flow.partsCount', { n: rows.length })}</Text>
                  </View>
                  <Chev size={18} color={c.muted} />
                </PressableScale>
                {isOpen
                  ? groupBy(rows, grp).map(([g, ps]) => (
                      <View key={g} className="gap-2 px-4 pb-3">
                        {g ? <Text variant="caption" className="text-muted">{g}</Text> : null}
                        <View className="flex-row flex-wrap gap-2">
                          {ps.map((p) => <Chip key={p.id} label={label(p)} selected={picked('part', p.id)} onPress={() => onPart(p)} />)}
                        </View>
                      </View>
                    ))
                  : null}
              </Card>
            );
          })}
    </View>
  );
}
