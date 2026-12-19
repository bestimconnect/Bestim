import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/PageHeader';
import { Segment } from '@/components/money/Segment';
import { PressableScale, Text, ToggleRow } from '@/components/ui';
import { toastError } from '@/components/Toast';
import { askLocation } from '@/lib/location';
import { applyLanguage } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { sheet } from '@/lib/sheet';
import { supabase } from '@/lib/supabase';
import { shadows, useColors } from '@/lib/theme';
import { useSettings, type Language } from '@/stores/settingsStore';

// Appearance and language (v2 strip 10.2): language pills, the two theme previews (the only theme control, Q166), units.
export default function AppearanceScreen() {
  const { t } = useTranslation();
  const userId = useSession()?.user.id;
  const { language, setLanguage, theme, setTheme, shareLocation } = useSettings();
  // Turning it on asks the phone once; if the person says no, it stays off.
  const turnLocation = async (on: boolean) => {
    const allowed = on && (await askLocation());
    useSettings.getState().set({ shareLocation: allowed });
    if (on && !allowed) toastError(t('account.location.denied')); // R4-B-12
  };

  // The language change restarts the app, so it is confirmed first (same flow as before).
  const pickLanguage = (next: Language) => {
    if (next === language) return;
    sheet(t('account.switchTitle'), t('account.switchBody'), [
      { text: t('account.cancel'), style: 'cancel' },
      {
        text: t('account.switch'),
        onPress: () => {
          setLanguage(next);
          if (userId) supabase.from('profiles').update({ language: next }).eq('id', userId).then(() => {}); // best effort
          useSettings.getState().set({ resume: '/account/appearance' }); // reopened after the restart (UX #136)
          applyLanguage(next);
        },
      },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
      <PageHeader title={t('account.appearance.title')} />
      <ScrollView className="flex-1" contentContainerClassName="px-6 pb-8 pt-2" showsVerticalScrollIndicator={false}>
        <Text variant="body" className="text-muted" style={{ fontSize: 14 }}>{t('account.language')}</Text>
        <View className="mt-2">
          <Segment<Language> value={language ?? 'ar'} onChange={pickLanguage} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
        </View>
        <Text variant="caption" className="mx-1.5 mt-2 text-muted">{t('account.appearance.rtl')}</Text>

        <Text variant="body" className="mt-[22px] text-muted" style={{ fontSize: 14 }}>{t('account.appearance.theme')}</Text>
        <View className="mt-2 flex-row gap-[9px]">
          <Preview dark={false} on={theme === 'light'} label={t('account.appearance.light')} onPress={() => setTheme('light')} />
          <Preview dark on={theme === 'dark'} label={t('account.appearance.dark')} onPress={() => setTheme('dark')} />
        </View>

        <Text variant="body" className="mt-[22px] text-muted" style={{ fontSize: 14 }}>{t('account.appearance.units')}</Text>
        <Text variant="label" className="mt-1" style={{ fontSize: 14.5 }}>{t('account.appearance.unitsValue')}</Text>
        <ToggleRow value={shareLocation} onChange={turnLocation} label={t('account.location.title')} className="mt-[22px] gap-[13px] rounded-[22px] bg-white px-3.5 py-[13px]" style={{ boxShadow: shadows.ring }}>
          <View className="flex-1 gap-0.5">
            <Text variant="label">{t('account.location.title')}</Text>
            <Text variant="caption" className="text-muted">{t('account.location.body')}</Text>
          </View>
        </ToggleRow>
      </ScrollView>
    </SafeAreaView>
  );
}

/** A tile with a 66-high mini screen and a lime bar; the picked one gets the 2px ink ring. */
function Preview({ dark, on, label, onPress }: { dark: boolean; on: boolean; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <PressableScale accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} className="flex-1 rounded-[24px] bg-white p-3" style={{ boxShadow: on ? `0 0 0 2px ${c.ink}` : shadows.ring }}>
      <View className="h-[66px] items-center justify-end rounded-[14px] p-2" style={{ backgroundColor: dark ? '#0F1412' : '#F1F1F0', borderWidth: dark ? 0 : 1, borderColor: '#E7E8E6' }}>
        <View className="h-[14px] w-3/5 rounded-[7px]" style={{ backgroundColor: '#D3F53D' }} />
      </View>
      <Text variant="label" className="mt-2 text-center" style={{ fontSize: 13.5 }}>{label}</Text>
    </PressableScale>
  );
}
