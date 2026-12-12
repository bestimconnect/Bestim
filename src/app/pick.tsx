import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { Plus, SearchX } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/EmptyState';
import { Field, Item, Text } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { useOnline } from '@/lib/online';
import { fold, matches } from '@/lib/search';
import { usePick } from '@/lib/sheet';

// Search picker (brand, model, year). Opened with `pickOption()` from src/lib/sheet.ts.
export default function Pick() {
  const { t } = useTranslation();
  const { title, options, allowCustom, onPick } = usePick();
  const [query, setQuery] = useState('');
  const online = useOnline();
  const found = useMemo(() => options.filter((o) => (!o.searchOnly || query.trim()) && matches(query, o.label, o.hint ?? '', o.also ?? '')), [options, query]);
  const typed = query.trim();
  const numeric = options.length > 0 && options.every((o) => /^\d+$/.test(o.label)); // the year list: a number pad, not letters (BUG-016)
  // Offer the typed text only when it is not already a row (typing "Corolla" should not also offer "use Corolla").
  const isNew = !found.some((o) => fold(o.label) === fold(typed) || fold(o.hint ?? '') === fold(typed));

  // #53: the next list opens on its own right after a pick; a stray second tap must not pick in it.
  const ready = useRef(false);
  useEffect(() => {
    const id = setTimeout(() => (ready.current = true), 400);
    return () => clearTimeout(id);
  }, []);

  const pick = (id: string | null, label: string) => {
    if (!ready.current) return;
    router.back();
    Haptics.selectionAsync();
    onPick({ id, label });
  };

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      {/* iOS page sheet: a black backdrop shows above it (P8-I15) */}
      {Platform.OS === 'ios' ? <StatusBar style="light" /> : null}
      <PageHeader title={title} />
      <View className="flex-1 gap-4 px-6 pt-2">
        <Field label={t('pick.search')} value={query} onChangeText={setQuery} autoCorrect={false} keyboardType={numeric ? 'number-pad' : 'default'} returnKeyType="search" autoFocus accessibilityLabel={`${t('pick.search')}: ${title}`} />
        <FlatList showsVerticalScrollIndicator={false}
          data={found}
          keyExtractor={(o) => o.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={12}
          contentContainerClassName="gap-2"
          contentContainerStyle={{ paddingBottom: 120 }}
          renderItem={({ item }) => (
            <View style={{ paddingStart: query ? 0 : (item.depth ?? 0) * 16 }}>
              <Item title={item.label} subtitle={item.hint} chevron={false} onPress={() => pick(item.id, item.label)} />
            </View>
          )}
          ListEmptyComponent={allowCustom && typed ? <Text className="px-1 text-muted">{t('pick.empty')}</Text> : <EmptyState icon={SearchX} title={t(!online && !options.length ? 'pick.offline' : allowCustom ? 'pick.type' : 'pick.empty')} />}
          ListFooterComponent={
            allowCustom && typed && isNew ? <Item icon={Plus} title={t('pick.custom', { text: typed })} chevron={false} onPress={() => pick(null, typed)} /> : null
          }
        />
      </View>
    </SafeAreaView>
  );
}
