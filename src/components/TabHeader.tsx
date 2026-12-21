import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, Menu } from 'lucide-react-native';
import { I18nManager, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CarPill } from '@/components/CarPill';
import { BellButton, PressableScale, Text } from '@/components/ui';
import { shadows, useColors } from '@/lib/theme';

/**
 * The top of Money, Timeline and My cars: the car pill and the bell on the page, then a large title.
 * `back`: a pushed page gets a round back button first and no car pill. The ☰ menu is on Home only.
 * `noCar`: My cars lists every car, so no switcher: the title and the bell share one row.
 */
export function TabHeader({ title, allCars, back, noCar }: { title: string; allCars?: boolean; back?: boolean | 'home'; noCar?: boolean }) {
  const { t } = useTranslation();
  const c = useColors();
  const Back = I18nManager.isRTL ? ChevronRight : ChevronLeft;
  if (noCar) return (
    <View className="flex-row items-center gap-3 pt-2">
      <View className="min-w-0 flex-1"><Text variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text></View>
      <BellButton tone="paper" />
    </View>
  );
  return (
    <View className="gap-3 pt-2">
      <View className="flex-row items-center gap-3">
        {!back ? null : (
          // Opened from a link with nothing behind it (/history #124, a part from a notification BUG-036): the arrow goes Home.
          <PressableScale accessibilityRole="button" accessibilityLabel={t('back')} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} hitSlop={5} className="h-11 w-11 items-center justify-center rounded-full bg-white" style={{ boxShadow: shadows.ring }}>
            <Back size={22} color={c.ink} />
          </PressableScale>
        )}
        {/* A pushed page (a part, a visit's corrections) is about one car: no switcher that would name another (BUG-045). */}
        {back === true ? null : <CarPill allCars={allCars} />}
        <View className="flex-1" />
        <BellButton tone="paper" />
      </View>
      <Text variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
    </View>
  );
}

/** v2 (Q133): the ☰ on Home opens the Menu (account and settings). */
export function MenuButton() {
  const { t } = useTranslation();
  const c = useColors();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={t('tabs.menu')} onPress={() => router.push('/account')} hitSlop={5} className="h-11 w-11 items-center justify-center rounded-full border border-[#1018140D] bg-white" style={{ boxShadow: shadows.lift }}>
      <Menu size={20} color={c.ink} />
    </PressableScale>
  );
}
