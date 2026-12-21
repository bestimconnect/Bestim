import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui';
import { priceNow, type Plan } from '@/lib/entitlements';

/** The sale under a plan's price: the old price crossed out, "40% off" and the end date. Nothing when the plan has no sale on now. */
export function SaleLine({ plan, yearly = false }: { plan: Plan; yearly?: boolean }) {
  const { t, i18n } = useTranslation();
  const p = priceNow(plan, yearly);
  if (!p.was || !p.price || !p.endsAt) return null;
  const name = i18n.language === 'ar' ? plan.sale?.name_ar : plan.sale?.name_en;
  const fmt = (n: number) => n.toLocaleString('en-US');
  return (
    <View className="gap-0.5" accessible accessibilityLabel={t('plans.sale.a11y', { price: fmt(p.price), was: fmt(p.was) })}>
      <View className="flex-row items-center gap-2">
        <Text variant="caption" className="text-muted" style={{ textDecorationLine: 'line-through' }}>{fmt(p.was)}</Text>
        {p.pct ? (
          <View className="rounded-full bg-lime px-2 py-0.5"><Text variant="caption" className="font-medium text-[#222E29]">{t('plans.sale.off', { pct: p.pct })}</Text></View>
        ) : null}
      </View>
      <Text variant="caption" className="text-muted">{[name, t('plans.sale.until', { date: format(parseISO(p.endsAt), 'd MMM yyyy', { locale: i18n.language === 'ar' ? ar : enUS }) })].filter(Boolean).join(' · ')}</Text>
    </View>
  );
}
