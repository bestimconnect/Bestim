import { Platform, UIManager } from 'react-native';

import i18n from '@/lib/i18n';

// One date rule for services and expenses (Q188, BUG-012): any past day, none in the future, picked on the phone's own calendar.
// Android's dialog draws month and day names in the phone's language (no locale option there); its buttons follow the app.

const picker = (): typeof import('@react-native-community/datetimepicker') | null => {
  try {
    if (UIManager.hasViewManagerConfig?.('RNDateTimePicker') || Platform.OS === 'android') return require('@react-native-community/datetimepicker');
  } catch {}
  return null;
};

/** Local yyyy-MM-dd (never toISOString). */
export const dayOf = (d: Date) => d.toLocaleDateString('en-CA');

/** Android: opens the calendar dialog and returns 'opened'. iOS: returns 'inline' (show <IosDatePicker>). A build without the module: null (use a list). */
export function openDatePicker(date: string, onPick: (day: string) => void): 'opened' | 'inline' | null {
  const p = picker();
  if (!p) return null;
  if (Platform.OS !== 'android') return 'inline';
  p.DateTimePickerAndroid.open({
    value: new Date(`${date}T00:00:00`),
    maximumDate: new Date(),
    positiveButton: { label: i18n.t('common.done') },
    negativeButton: { label: i18n.t('common.cancel') },
    onChange: (e: { type: string }, d?: Date) => { if (e.type === 'set' && d) onPick(dayOf(d)); },
  });
  return 'opened';
}

export function IosDatePicker({ date, onChange }: { date: string; onChange: (day: string) => void }) {
  const Picker = require('@react-native-community/datetimepicker').default;
  return <Picker value={new Date(`${date}T00:00:00`)} mode="date" display="inline" maximumDate={new Date()} locale={i18n.language === 'ar' ? 'ar' : 'en'} onChange={(_: unknown, d?: Date) => d && onChange(dayOf(d))} />;
}
