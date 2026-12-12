import { router } from 'expo-router';
import { showUpgrade, useLock } from '@/lib/entitlements';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/PageHeader';
import { Button, Field, FooterBar, IconTile, Note, Text } from '@/components/ui';
import { useColors } from '@/lib/theme';

// v2 flow 13 "confirm delete": the delete button stays off until the user types the word (the car's name). Shared by delete-vehicle (Q36).
// Both deletes are soft: kept 30 days, restored from Recently deleted (cars) or at sign-in (account).
type Props = { header: string; title: string; name?: string; body: string; keep: string; error: string; confirmLabel: string; word: string; exportable?: boolean; vehicleId?: string; onDelete: () => Promise<void>; onKeep?: () => void };

export function DeleteConfirm({ header, title, name, body, keep, error, confirmLabel, word, exportable = true, vehicleId, onDelete, onKeep = router.back }: Props) {
  const { t } = useTranslation();
  const exp = useLock('export'); // Basic can't export: show the Pro sheet, not a form that fails (UX #69)
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [typed, setTyped] = useState('');
  const match = !!word.trim() && typed.trim().toLowerCase() === word.trim().toLowerCase();
  const run = async () => {
    if (!match) return;
    setBusy(true);
    setFailed(false);
    try {
      await onDelete();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader title={header} />
      {/* Keeps the bottom button above the keyboard; Android is edge-to-edge, so the window no longer shrinks for it (BUG-025). */}
      <KeyboardAvoidingView className="flex-1" behavior="padding">
      <ScrollView showsVerticalScrollIndicator={false} className="flex-1" contentContainerClassName="grow gap-4 px-6 pb-4 pt-6" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
        <View className="items-center"><IconTile icon={Trash2} tone="blush" size={72} color={c.danger} /></View>
        <Text variant="title" className="text-center">{title}</Text>
        {name ? <Text variant="label" className="text-center text-muted">{name}</Text> : null}
        <Text variant="body" className="px-2 text-center text-muted">{body}</Text>
        <Field label={confirmLabel} value={typed} onChangeText={setTyped} autoCapitalize="none" autoCorrect={false} />
        {failed ? <Note tone="warning" text={error} /> : null}
      </ScrollView>
      <FooterBar inset={false}>
        <Button title={t('feedback.delete.now')} variant="danger" loading={busy} disabled={!match} onPress={run} />
        {exportable ? <Button title={t('feedback.delete.export')} variant="soft" onPress={() => (exp.locked ? showUpgrade('feature', exp.ent, null, 'export') : router.push(vehicleId ? { pathname: '/account/export', params: { vehicleId } } : '/account/export'))} /> : null}
        <Button title={keep} variant="link" onPress={onKeep} />
      </FooterBar>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
