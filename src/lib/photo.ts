import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';

import i18n from './i18n';
import { sheet } from './sheet';

/** Phone photos are several MB; the storage buckets refuse files over 2 MB (avatars) / 5 MB (receipts), so a picked photo
 *  is shrunk to `max` px on its long side before upload (P8-14). */
export async function shrink(a: ImagePicker.ImagePickerAsset, max: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(a.uri);
  if (Math.max(a.width, a.height) > max) ctx.resize(a.width >= a.height ? { width: max } : { height: max });
  const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
  return out.uri;
}

/** iOS drops a picker opened while the choice sheet is still sliding out. ponytail: fixed wait, a native "sheet closed" event would be exact. */
export const afterSheet = () => new Promise((r) => setTimeout(r, 550));

/** v2 flow 13 "photo source": Take photo / Choose from library, then the photo's uri (null when cancelled). A denied camera says so instead of failing silently. */
export function pickPhoto(): Promise<string | null> {
  return new Promise((resolve) => {
    const go = (from: 'camera' | 'library') => async () => {
      await afterSheet();
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
      if (from === 'camera') {
        const ok = await ImagePicker.requestCameraPermissionsAsync();
        if (!ok.granted) {
          // A sheet, not a toast: a toast sits behind the capture sheet (P8-I18).
          sheet(i18n.t('account.photo.denied'), undefined, [
            { text: i18n.t('notifPrefs.openSettingsGo'), onPress: () => Linking.openSettings() },
            { text: i18n.t('account.cancel'), style: 'cancel' },
          ]);
          return resolve(null);
        }
      }
      const r = await (from === 'camera' ? ImagePicker.launchCameraAsync(opts) : ImagePicker.launchImageLibraryAsync(opts));
      resolve(r.canceled ? null : await shrink(r.assets[0], 1600));
    };
    sheet(i18n.t('restore.photoTitle'), undefined, [
      { text: i18n.t('account.photo.take'), onPress: go('camera') },
      { text: i18n.t('account.photo.choose'), onPress: go('library') },
      { text: i18n.t('account.cancel'), style: 'cancel', onPress: () => resolve(null) },
    ]);
  });
}
