import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useEffect, useRef } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { updateState, type AppUpdate } from '@/lib/appUpdate';
import { sheet } from '@/lib/sheet';
import { supabase } from '@/lib/supabase';
import { Button, Text } from './ui';

/** NEW-18 / decisions Q153: an app older than the server's min_version asks to be updated; past required_after it can't be skipped. */
export function UpdateGate() {
  const { t } = useTranslation();
  const asked = useRef(false);
  const { data } = useQuery({
    queryKey: ['app_config', 'app_update'],
    queryFn: async () => {
      const { data, error } = await supabase.from('app_config').select('value').eq('key', 'app_update').maybeSingle();
      if (error) throw error;
      return (data?.value ?? null) as AppUpdate | null;
    },
  });
  const url = Platform.OS === 'ios' ? data?.ios_url : data?.android_url;
  // No store link for this phone yet = nothing the owner could do, so no prompt.
  const state = url ? updateState(Constants.expoConfig?.version ?? '0.0.0', data) : 'ok';
  const open = () => url && Linking.openURL(url);

  useEffect(() => {
    if (state !== 'ask' || asked.current) return;
    asked.current = true; // once per launch
    sheet(t('update.title'), t('update.body'), [{ text: t('update.cta'), onPress: open }, { text: t('update.later'), style: 'cancel' }]);
  });

  if (state !== 'must') return null;
  return (
    <View style={StyleSheet.absoluteFill} className="justify-center gap-4 bg-paper p-6" accessibilityViewIsModal>
      <Text variant="heading">{t('update.title')}</Text>
      <Text variant="body" className="text-muted">{t('update.mustBody')}</Text>
      <Button title={t('update.cta')} onPress={open} />
    </View>
  );
}
