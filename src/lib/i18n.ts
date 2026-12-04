// Hermes has no Intl.PluralRules: without this every count read the "other" form ("3 سجل", "1 records").
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/ar.js';
import '@formatjs/intl-pluralrules/locale-data/en.js';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DevSettings, I18nManager, Platform } from 'react-native';
import * as Updates from 'expo-updates';

import ar from '@/locales/ar.json';
import en from '@/locales/en.json';
import { useSettings, type Language } from '@/stores/settingsStore';
import { setDoneLabel } from './numberInput';

i18n.use(initReactI18next).init({
  resources: { ar: { common: ar }, en: { common: en } },
  lng: 'ar',
  fallbackLng: 'ar',
  defaultNS: 'common',
  interpolation: { escapeValue: false },
});
const syncDone = () => setDoneLabel(i18n.t('common.done'));
syncDone();
i18n.on('languageChanged', syncDone);

/** Switch language; flips layout direction and reloads if needed. Dynamic RTL does not work in Expo Go (dev build only). */
export function applyLanguage(lng: Language) {
  if (i18n.language !== lng) i18n.changeLanguage(lng);
  const rtl = lng === 'ar';
  if (Platform.OS !== 'web' && I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
    useSettings.getState().set({ skipSplash: true }); // the reload below must not replay the splash animation
    // The store saves to disk in the background: write it now and wait, so the reload never starts before the
    // new language (and the current car) are on disk (BUG-015).
    const { name, storage, version } = useSettings.persist.getOptions();
    Promise.resolve(storage?.setItem(name!, { state: useSettings.getState(), version: version ?? 0 }))
      .catch(() => {})
      // reloadAsync can fail in dev-client builds; DevSettings.reload is the dev fallback.
      .then(() => Updates.reloadAsync())
      .catch(() => DevSettings.reload());
  }
}

export default i18n;
