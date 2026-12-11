import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, Menu } from 'lucide-react-native';
import { I18nManager, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CarPill } from '@/components/CarPill';
import { BellButton, PressableScale, Text } from '@/components/ui';
import { shadows, useColors } from '@/lib/theme';

/**
 * The top of Money, My cars and Menu: the car pill and the bell on the page, then a large title.
 * `back`: a pushed page gets a round back button first and no car pill; a tab's own page gets the ☰ menu there instead (Q165).
 */
export function TabHeader({ title, allCars, back }: { title: string; allCars?: boolean; back?: boolean | 'home' }) {
  const { t } = useTranslation();
  const c = useColors();
  const Back = I18nManager.isRTL ? ChevronRight : ChevronLeft;
  return (
    <View className="gap-3 pt-2">
      <View className="flex-row items-center gap-3">
        {!back ? <MenuButton /> : back === 'home' || router.canGoBack() ? (
          // 'home': opened from a link with nothing behind it (/history, #124), the arrow then goes Home.
          <PressableScale accessibilityRole="button" accessibilityLabel={t('back')} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} hitSlop={5} className="h-11 w-11 items-center justify-center rounded-full bg-white" style={{ boxShadow: shadows.ring }}>
            <Back size={22} color={c.ink} />
          </PressableScale>
        ) : null}
        {/* A pushed page (a part, a visit's corrections) is about one car: no switcher that would name another (BUG-045). */}
        {back === true ? null : <CarPill allCars={allCars} />}
        <View className="flex-1" />
        <BellButton tone="paper" />
      </View>
      <Text variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
    </View>
  );
}

/** v2 (Q133, Q165): the ☰ in the same corner of every tab's top row opens the Menu (account and settings). */
export function MenuButton() {
  const { t } = useTranslation();
  const c = useColors();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={t('tabs.menu')} onPress={() => router.push('/account')} hitSlop={5} className="h-11 w-11 items-center justify-center rounded-full border border-[#1018140D] bg-white" style={{ boxShadow: shadows.lift }}>
      <Menu size={20} color={c.ink} />
    </PressableScale>
  );
}
