import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { Camera, Crown, Download, LayoutGrid, Share2, Users } from 'lucide-react-native';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Button, Card, FooterBar, Rise, Text } from '@/components/ui';
import { planLabel, planLines, useEntitlements, usePlans, FEATURES } from '@/lib/entitlements';
import { POP } from '@/lib/motion';

// Shown once, right after a confirmed payment: a celebration, then what the plan unlocked, each row a way to try it.
// A row with no `to` (widgets live on the home screen, not in the app) only explains.
const UNLOCKS = [
  { key: 'family_garage', icon: Users, to: '/family' },
  { key: 'receipt_photos', icon: Camera, to: '/add-record' },
  { key: 'share_history', icon: Share2, to: '/passport' },
  { key: 'export', icon: Download, to: '/account/export' },
  { key: 'widgets', icon: LayoutGrid, to: null },
] as const;

export default function ProWelcome() {
  const { t, i18n } = useTranslation();
  const { plan: planId } = useLocalSearchParams<{ plan?: string }>();
  const plan = usePlans().data?.find((p) => p.id === planId);
  const until = useEntitlements().data?.expires_at;
  const has = (plan?.entitlements ?? {}) as Record<string, unknown>;
  // The car/voice/record limits: planLines lists limits first, then features (shown as rows below).
  const limits = plan ? planLines(t, plan).slice(0, -FEATURES.filter((f) => has[f]).length || undefined) : [];

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const home = () => {
    router.dismissAll();
    router.dismissTo('/');
  };

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="gap-3 px-5 pb-6 pt-8">
        <Animated.View entering={POP} className="h-24 w-24 items-center justify-center self-center rounded-full bg-lime">
          <Crown size={44} color="#171B19" strokeWidth={2.2} />
        </Animated.View>
        <Text variant="title" className="text-center">{t('proWelcome.title', { plan: plan ? planLabel(plan) : '' })}</Text>
        {until ? <Text className="text-center text-muted">{t('proWelcome.until', { date: format(parseISO(until), 'd MMMM yyyy', { locale: i18n.language === 'ar' ? ar : enUS }) })}</Text> : null}
        {limits.length ? <Text variant="label" className="text-center">{limits.join(' · ')}</Text> : null}
        <Text variant="heading" className="pt-3">{t('proWelcome.try')}</Text>
        {UNLOCKS.filter((u) => has[u.key]).map(({ key, icon: Icon, to }, i) => (
          <Rise key={key} index={i}>
            <Card className="flex-row items-center gap-3 p-4" onPress={to ? () => router.push(to as Href) : undefined}>
              <Icon size={22} color="#8A938E" />
              <View className="flex-1 gap-1">
                <Text variant="label">{t(`proWelcome.${key}.title`)}</Text>
                <Text variant="caption" className="text-muted">{t(`proWelcome.${key}.body`)}</Text>
              </View>
            </Card>
          </Rise>
        ))}
      </ScrollView>
      <FooterBar inset={false}>
        <Button title={t('proWelcome.start')} onPress={home} />
      </FooterBar>
    </SafeAreaView>
  );
}
