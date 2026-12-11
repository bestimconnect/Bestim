import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui';

/** The invoice thumbnails inside a receipt; a tap shows one full screen (visit and expense pages). `uris` are signed links. */
export function ReceiptPhotos({ uris }: { uris: string[] }) {
  const { t } = useTranslation();
  const [big, setBig] = useState<string | null>(null);
  return (
    <View className="flex-row flex-wrap items-center gap-3 pt-3">
      {uris.map((uri) => (
        <Pressable key={uri} accessibilityRole="imagebutton" accessibilityLabel={t('recordView.photo')} onPress={() => setBig(uri)}>
          <Image source={{ uri }} style={{ width: 48, height: 60, borderRadius: 8 }} contentFit="cover" />
        </Pressable>
      ))}
      <Text variant="tag" style={{ color: '#6B746F' }}>{t('recordView.photo')}</Text>
      <Modal visible={!!big} transparent animationType="fade" onRequestClose={() => setBig(null)}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('recordView.close')} className="flex-1 justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.92)' }} onPress={() => setBig(null)}>
          {big ? <Image source={{ uri: big }} style={{ width: '100%', height: '85%' }} contentFit="contain" /> : null}
        </Pressable>
      </Modal>
    </View>
  );
}
