import { router } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { I18nManager, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PressableScale, Text } from '@/components/ui';
import { shadows, useColors } from '@/lib/theme';

const goHome = () => router.dismissTo('/');

/** v2 flat page top: round white back button, title (with an optional line), an optional action at the other end.
 * `onBack` replaces router.back (e.g. one step back in a form); `fallback` = where back goes when there is nothing to go back to
 * (a screen opened from a link or after a restart): Home unless the page says otherwise (BUG-036). */
export function PageHeader({ title, sub, right, back = true, onBack, fallback = goHome }: { title?: string; sub?: string; right?: ReactNode; back?: boolean; onBack?: () => void; fallback?: () => void }) {
  const { t } = useTranslation();
  const c = useColors();
  const Back = I18nManager.isRTL ? ChevronRight : ChevronLeft;
  return (
    <View className="min-h-[60px] flex-row items-center gap-3 px-6 pb-2 pt-2">
      {back ? (
        <PressableScale accessibilityRole="button" accessibilityLabel={t('back')} onPress={() => (onBack ? onBack() : router.canGoBack() ? router.back() : fallback())} hitSlop={5} className="h-11 w-11 items-center justify-center rounded-full bg-white" style={{ boxShadow: shadows.ring }}>
          <Back size={22} color={c.ink} />
        </PressableScale>
      ) : null}
      <View className="flex-1 justify-center">
        <Text variant="heading" numberOfLines={1}>{title}</Text>
        {sub ? <Text variant="caption" className="text-muted" numberOfLines={1}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}
