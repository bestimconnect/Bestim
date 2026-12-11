import * as Haptics from 'expo-haptics';
import { Image, type ImageSource } from 'expo-image';
import { type ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { PressableScale, Text } from '@/components/ui';
import { easeOut } from '@/lib/motion';
import { useColors } from '@/lib/theme';

// The receipt (Phase 6B, Shady 2026-12-04): every saved record is shown as a workshop-style bill. Review before saving,
// the "تم" stamp after saving (manual, voice, expense), and old records opened from Expenses / Timeline all use it.
// The paper stays light in dark mode (it is a piece of paper); everything around it follows the theme.
const PAPER = '#F7F8F4';
const INK = '#222E29';
const SUB = '#6B746F';
const DASH = '#D3D8D4';
const GOOD = '#3E9B4F';

export type ReceiptLine = { key: string; art?: ImageSource | number; name: string; sub?: string; amount?: number | null; onPress?: () => void };
export type ReceiptMeta = { label: string; value: string; ltr?: boolean };
type Props = {
  title: string;
  subtitle?: string;
  refNo?: string; // top corner, Latin (car name or record number)
  meta?: ReceiptMeta[];
  lines: ReceiptLine[];
  onAdd?: () => void;
  addLabel?: string;
  total?: number | null;
  photo?: ReactNode; // the invoice thumbnail, inside the paper
  footer?: string;
  stamp?: boolean; // print down from the top, then the stamp lands (once)
  onStamped?: () => void;
};

const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });

function Dash() {
  return (
    <View className="flex-row overflow-hidden" style={{ height: 1.5, gap: 4 }}>
      {Array.from({ length: 60 }, (_, i) => <View key={i} style={{ width: 6, height: 1.5, backgroundColor: DASH }} />)}
    </View>
  );
}

/** A fake barcode from the record number, so each receipt looks like its own. */
function Barcode({ seed }: { seed: string }) {
  const bars = Array.from({ length: 36 }, (_, i) => ((seed.charCodeAt(i % Math.max(seed.length, 1)) || 7) + i * 7) % 3 + 1);
  return (
    <View className="flex-row self-center" style={{ height: 22, gap: 2, marginTop: 10 }}>
      {bars.map((w, i) => <View key={i} style={{ width: w, height: 22, backgroundColor: INK }} />)}
    </View>
  );
}

export function Receipt({ title, subtitle, refNo, meta = [], lines, onAdd, addLabel, total, photo, footer, stamp, onStamped }: Props) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const still = useReducedMotion();
  const [h, setH] = useState(0);
  const drop = useSharedValue(stamp && !still ? 1 : 0); // 1 = still inside the printer
  const mark = useSharedValue(stamp ? (still ? 1 : 0) : 0);
  const rtl = i18n.dir() === 'rtl';

  useEffect(() => {
    if (!stamp || still || !h) return;
    const landed = () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onStamped?.();
    };
    drop.value = withTiming(0, { duration: 1100, easing: easeOut });
    mark.value = withDelay(1200, withSpring(1, { damping: 11, stiffness: 220 }, (done) => { if (done) runOnJS(landed)(); }));
  }, [stamp, still, h]); // eslint-disable-line react-hooks/exhaustive-deps

  const paperStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -drop.value * h }] }));
  const stampStyle = useAnimatedStyle(() => ({ opacity: mark.value, transform: [{ rotate: '-14deg' }, { scale: 2.4 - 1.4 * mark.value }] }));

  return (
    <View style={{ overflow: stamp ? 'hidden' : 'visible' }}>
      <Animated.View style={paperStyle} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        <View style={{ backgroundColor: PAPER, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 22 }}>
          <View className="flex-row items-start justify-between gap-3 pb-3">
            <View className="min-w-0 flex-1">
              <Text variant="heading" className="font-bold" style={{ color: INK }} numberOfLines={2}>{title}</Text>
              {subtitle ? <Text variant="caption" style={{ color: SUB }} numberOfLines={2}>{subtitle}</Text> : null}
            </View>
            {refNo ? <Text variant="tag" style={{ color: SUB, writingDirection: 'ltr', textAlign: 'left' }} numberOfLines={2}>{refNo}</Text> : null}
          </View>
          <Dash />
          {meta.length ? (
            <>
              <View className="flex-row flex-wrap py-3" style={{ rowGap: 8 }}>
                {meta.map((m) => (
                  <View key={m.label} style={{ width: '50%' }}>
                    <Text variant="tag" style={{ color: SUB }}>{m.label}</Text>
                    <Text variant="body-sm" className="font-medium" style={{ color: INK, writingDirection: m.ltr ? 'ltr' : undefined, textAlign: rtl ? 'right' : 'left' }}>{m.value}</Text>
                  </View>
                ))}
              </View>
              <Dash />
            </>
          ) : null}
          {lines.map((l) => {
            const row = (
              <View className="min-h-[48px] flex-row items-center gap-2.5 py-2">
                {l.art ? <Image accessible={false} source={l.art} contentFit="contain" style={{ width: 32, height: 32 }} /> : null}
                <View className="min-w-0 flex-1">
                  <Text variant="body-sm" style={{ color: INK }} numberOfLines={2}>{l.name}</Text>
                  {l.sub ? <Text variant="tag" style={{ color: SUB }} numberOfLines={1}>{l.sub}</Text> : null}
                </View>
                {l.amount != null ? <Text variant="body-sm" className="font-medium" style={{ color: INK, writingDirection: 'ltr' }}>{n(l.amount)}</Text> : null}
                {l.onPress ? <Text variant="body-sm" style={{ color: '#A3ABA6' }}>{rtl ? '‹' : '›'}</Text> : null}
              </View>
            );
            return (
              <View key={l.key} style={{ borderBottomWidth: 1, borderColor: '#E6E9E6' }}>
                {l.onPress ? <PressableScale accessibilityRole="button" accessibilityLabel={l.name} onPress={l.onPress}>{row}</PressableScale> : row}
              </View>
            );
          })}
          {onAdd ? (
            <PressableScale accessibilityRole="button" onPress={onAdd} className="min-h-[44px] justify-center">
              <Text variant="body-sm" className="font-medium" style={{ color: '#08736F' }}>+ {addLabel ?? t('receipt.addLine')}</Text>
            </PressableScale>
          ) : null}
          {total != null ? (
            <View className="flex-row items-baseline justify-between pt-3">
              <Text variant="caption" style={{ color: SUB }}>{t('receipt.total')}</Text>
              <View className="flex-row items-baseline gap-1.5" style={{ direction: 'ltr' }}>
                <Text variant="num-m" style={{ color: INK }}>{n(total)}</Text>
                <Text variant="caption" style={{ color: SUB }}>{t('expenses.currency')}</Text>
              </View>
            </View>
          ) : null}
          {photo}
          <Barcode seed={refNo ?? title} />
          <Text variant="tag" className="pt-2 text-center" style={{ color: SUB }}>{footer ?? t('receipt.footer')}</Text>
        </View>
        {/* torn bottom edge: half-circles cut in the page colour */}
        <View className="flex-row justify-between overflow-hidden" style={{ height: 7, marginTop: -7 }} pointerEvents="none">
          {Array.from({ length: 30 }, (_, i) => <View key={i} style={{ width: 12, height: 14, borderRadius: 7, backgroundColor: c.paper, marginTop: 0 }} />)}
        </View>
      </Animated.View>
      {stamp ? (
        <Animated.View pointerEvents="none" className="absolute self-center items-center rounded-xl px-5 py-2" style={[{ bottom: 18, borderWidth: 3, borderColor: GOOD, backgroundColor: 'rgba(255,255,255,0.7)' }, stampStyle]} accessibilityLabel={t('receipt.stamp')}>
          {/* BUG-037: lands on the barcode at the foot of the receipt, not over the date and job; no English "SAVED" under it */}
          <Text variant="title-m" className="font-bold" style={{ color: GOOD }}>{t('receipt.stamp')}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}
