import { router, useLocalSearchParams } from 'expo-router';
import { SaleLine } from '@/components/SaleLine';
import { Check, Lock, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, PressableScale, Text, useSheetBottom } from '@/components/ui';
import {
  ctaText, payRoute, FEATURES, LIMITS, planLabel, planLines, planRaising, planWith, priceText, subscribe, useEntitlements, useFeatureLocks, usePlans, type Feature, type Limit,
} from '@/lib/entitlements';
import { shadows, useColors } from '@/lib/theme';

// "This is a Pro feature" / "You reached your limit" (decisions Q121). Opened by showUpgrade() in src/lib/entitlements.ts.
// The line under the title is the admin's lock message (dashboard → Plans), else the standard text.
export default function Upgrade() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const bottom = useSheetBottom();
  const { kind, key, n } = useLocalSearchParams<{ kind: 'feature' | 'limit'; key?: string; n?: string }>();
  const ent = useEntitlements().data;
  const plans = usePlans().data ?? [];
  const lock = useFeatureLocks().data?.find((l) => l.id === key);
  const [busy, setBusy] = useState(false);
  const mine = plans.find((p) => p.id === ent?.plan_id);
  const isFeature = kind === 'feature' && !!key;
  const target = isFeature ? planWith(plans, mine?.id, key as Feature) : planRaising(plans, mine, key as Limit | undefined);

  // Q179: a link with no or an unknown kind/key (bestim://upgrade) opens Plans instead of an empty sheet.
  const known = kind === 'feature' ? FEATURES.includes(key as Feature) : kind === 'limit' && (!key || LIMITS.includes(key as Limit));
  useEffect(() => {
    if (!known) router.replace('/plans');
  }, [known]);
  // Cars are said in words ("سيارتين", Q174); other limits keep the number.
  const title = isFeature ? t(`plans.feature.${key}`) : n && mine ? (key === 'max_cars' ? t('plans.limitTitleCars', { plan: planLabel(mine), n: t('plans.carCount', { count: Number(n) }) }) : t('plans.limitTitle', { n, plan: planLabel(mine) })) : t('plans.limitTitleShort');
  const msg = (i18n.language === 'ar' ? lock?.msg_ar : lock?.msg_en) || (isFeature ? t(`plans.featureDesc.${key}`) : t('plans.limitBody'));
  const own = isFeature ? t(`plans.feature.${key}`) : '';
  // features first: they are the reason to upgrade; the limits follow
  const featureLabels = FEATURES.map((f) => t(`plans.feature.${f}`));
  const lines = target
    ? planLines(t, target, mine).filter((l) => l !== own).sort((a, b) => Number(featureLabels.includes(b)) - Number(featureLabels.includes(a))).slice(0, 3)
    : [];

  const go = async () => {
    if (!target) return;
    setBusy(true);
    const paying = await subscribe(target, ent);
    router.back();
    if (paying) setTimeout(() => router.push(payRoute(target)), 350); // after the sheet has closed
  };
  const seeAll = () => {
    router.back();
    setTimeout(() => router.push('/plans'), 350); // after the sheet has closed
  };

  return (
    <View className="gap-4 rounded-t-screen bg-sheet px-6 pt-6" style={{ paddingBottom: bottom + 16 }}>
      <View className="min-h-11 flex-row items-center gap-3">
        <View className="flex-1 flex-row">
          {target ? (
            <View className="flex-row items-center gap-1.5 rounded-full bg-panel px-3 py-1.5">
              <View className="h-[7px] w-[7px] rounded-full bg-lime" />
              <Text variant="caption" className="text-onpanel">{isFeature ? t('plans.isFeature', { plan: planLabel(target) }) : t('plans.limitLifts', { plan: planLabel(target) })}</Text>
            </View>
          ) : null}
        </View>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('capture.quick.close')} onPress={router.back} hitSlop={5} className="h-11 w-11 items-center justify-center rounded-full bg-white" style={{ boxShadow: shadows.ring }}>
          <X size={20} color={c.ink} />
        </PressableScale>
      </View>
      <View className="flex-row items-center gap-3">
        <View className="h-14 w-14 items-center justify-center rounded-full bg-lime">
          <Lock size={24} color="#171B19" />
        </View>
        <Text variant="title" className="flex-1" numberOfLines={2} style={{ fontSize: 22, lineHeight: 30 }}>{title}</Text>
      </View>
      <Text className="text-muted" numberOfLines={4} style={{ fontSize: 14.5, lineHeight: 23 }}>{msg}</Text>
      {target && lines.length ? (
        <View className="rounded-[24px] bg-white px-4 py-1.5" style={{ boxShadow: shadows.ring }}>
          <Text variant="caption" className="pb-1 pt-2.5 text-muted">{t('plans.alsoGet', { plan: planLabel(target) })}</Text>
          {lines.map((l, i) => (
            <View key={l} className={`min-h-[48px] flex-row items-center gap-2.5 ${i ? 'border-t border-line' : ''}`}>
              <Check size={16} color={c.teal} />
              <Text className="flex-1" style={{ fontSize: 14 }}>{l}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {target ? <Text variant="heading">{priceText(t, target)}</Text> : null}
      {target ? <SaleLine plan={target} /> : null}
      <View className="gap-2 pt-1">
        {target ? <Button title={ctaText(t, target, ent, true)} loading={busy} onPress={go} /> : null}
        <Button title={t(target ? 'plans.seeAll' : 'plans.close')} variant="secondary" onPress={target ? seeAll : router.back} />
      </View>
    </View>
  );
}
