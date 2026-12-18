import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { CloudOff } from 'lucide-react-native';

import { EmptyState, LoadingState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { PressableScale, Text } from '@/components/ui';
import { parseBody } from '@/lib/pageText';
import { supabase } from '@/lib/supabase';
import { shadows } from '@/lib/theme';

const PAGES = ['terms', 'privacy', 'refund', 'delete-account', 'support', 'about'] as const;
const EMAIL = /([\w.+-]+@[\w-]+\.[\w.]+)/;

/** Page text with every email address tappable (opens a new mail, SC-47.a). */
// UX-02: the line broke at the hyphen of info@bestim-eg.com: word joiners hold the address together, and an isolate keeps it in order inside Arabic.
const unbroken = (email: string) => `\u2068${email.replace(/-/g, '\u2060-\u2060')}\u2069`;

function Linked({ text }: { text: string }) {
  return text.split(EMAIL).map((part, i) =>
    i % 2 ? <Text key={i} className="text-teal" accessibilityRole="link" onPress={() => Linking.openURL(`mailto:${part}`).catch(() => {})}>{unbroken(part)}</Text> : part,
  );
}

// Privacy, terms, support, about: the text is edited in the admin dashboard (site_pages) and cached for offline.
export default function SitePageScreen() {
  const { slug: first } = useLocalSearchParams<{ slug: string }>();
  const [slug, setSlug] = useState(first);
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'ar';
  const page = useQuery({
    queryKey: ['site_page', slug, lang],
    queryFn: async () => {
      const { data, error } = await supabase.from('site_pages' as never).select(`title:title_${lang}, body:body_${lang}`).eq('slug', slug).maybeSingle();
      if (error) throw error;
      return data as unknown as { title: string; body: string } | null;
    },
  });

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader title={t('account.help')} /* same name as the menu row; the tabs say which page */ />
      <View className="px-6 pt-1">
        {/* Full labels, 48 dp tall, wrapping instead of cutting words (SC-47). */}
        <View className="flex-row flex-wrap gap-2">
          {PAGES.map((p) => (
            <PressableScale key={p} accessibilityRole="tab" accessibilityState={{ selected: p === slug }} onPress={() => setSlug(p)} className={`min-h-[48px] justify-center rounded-full px-4 ${p === slug ? 'bg-ink' : 'bg-white'}`} style={p === slug ? undefined : { boxShadow: shadows.ring }}>
              <Text variant="body-sm" className={p === slug ? 'font-medium text-paper' : 'text-ink'}>{t(p === 'delete-account' ? 'account.deleteAccount' : `account.${p}`)}</Text>
            </PressableScale>
          ))}
        </View>
      </View>
      {page.data ? (
        <ScrollView className="flex-1" contentContainerClassName="px-6 pb-8 pt-5" showsVerticalScrollIndicator={false}>
          <Text variant="title" style={{ fontSize: 24, lineHeight: 32 }}>{page.data.title}</Text>
          {parseBody(page.data.body).map((b, i) =>
            b.type === 'h' ? (
              <Text key={i} variant="heading" className="mt-5">{b.text}</Text>
            ) : b.type === 'p' ? (
              <Text key={i} variant="body" className="mt-3.5" style={{ fontSize: 14.5, lineHeight: 25 }}><Linked text={b.text!} /></Text>
            ) : (
              <View key={i} className="mt-3.5 gap-2 ps-1">
                {b.items!.map((item) => (
                  <View key={item} className="flex-row gap-2.5">
                    <Text variant="body" className="w-3 text-muted" style={{ fontSize: 14.5, lineHeight: 25 }}>•</Text>
                    <Text variant="body" className="flex-1" style={{ fontSize: 14.5, lineHeight: 25 }}><Linked text={item} /></Text>
                  </View>
                ))}
              </View>
            ),
          )}
        </ScrollView>
      ) : page.isPending && page.fetchStatus !== 'paused' ? ( // R3-015: offline the request is paused, not loading
        <LoadingState />
      ) : (
        <EmptyState icon={CloudOff} tone="sky" title={t('feedback.error.title')} body={page.fetchStatus === 'paused' ? t('errors.network') : t('errors.generic')} action={t('feedback.error.retry')} onAction={() => page.refetch()} />
      )}
    </SafeAreaView>
  );
}
