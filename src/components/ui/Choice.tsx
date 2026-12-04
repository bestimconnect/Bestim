import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT } from '@/lib/motion';
import { Text } from './Text';

type Option<T extends string> = { value: T; label: string };

/** Figma `fresh/choice`: rounded-full segmented control, selected pill dark with light text. */
/** `className` overrides the track colour, e.g. `bg-line` on paper screens (09, 10). */
export function Choice<T extends string>({
  value,
  options,
  onChange,
  className = 'bg-paper',
  onDark = false,
}: {
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  className?: string;
  /** On the green bar: translucent track, lime pill. */
  onDark?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const still = useReducedMotion();
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const seg = width ? (width - 8 - (options.length - 1) * 4) / options.length : 0; // p-1 + gap-1
  return (
    <View className={`h-11 flex-row items-center gap-1 rounded-nav p-1 ${className}`} style={onDark ? undefined : { boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.10)' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {/* The pill slides between segments (decisions Q57). `left`, not translateX: RN mirrors it in RTL and under a
          forced-ltr parent alike, and the pill is out of flow and childless, so nothing else re-lays out. */}
      {seg ? (
        <Animated.View
          pointerEvents="none"
          className={`absolute bottom-1 top-1 rounded-nav ${onDark ? 'bg-lime' : 'bg-ink'}`}
          style={{ width: seg, left: 4 + index * (seg + 4), boxShadow: '0 2px 6px rgba(0,0,0,0.18)', transitionProperty: 'left', transitionDuration: still ? '0ms' : '220ms', transitionTimingFunction: EASE_OUT }}
        />
      ) : null}
      {options.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="button"
          accessibilityState={{ selected: value === o.value }}
          onPress={() => onChange(o.value)}
          hitSlop={{ top: 8, bottom: 8 }} // 32 dp segment, 48 dp touch area
          // Until the track is measured the selected segment paints itself, so there's no empty first frame.
          className={`h-full flex-1 items-center justify-center rounded-nav ${!seg && value === o.value ? (onDark ? 'bg-lime' : 'bg-ink') : ''}`}>
          <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} className={onDark ? (value === o.value ? 'text-[#222E29]' : 'text-onpanel') : value === o.value ? 'text-paper' : 'text-muted'}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
