import { Text as RNText, type TextStyle } from 'react-native';

import { useColors } from '@/lib/theme';

/**
 * The big thin numeral (v2 `.num`, Figma Number/*): Poppins Light, tabular, -0.04em tracking, always left-to-right so digits
 * never reorder; the unit sits beside it at 0.42 of the size in muted. Shrinks to fit instead of wrapping.
 */
/** `fit={false}`: short values in fixed cells; iOS can over-shrink a fitted numeral in a row that grows (NEW-16: "5" drawn as a dot). */
export function Num({ value, unit, size = 28, color, fit = true }: { value: string; unit?: string; size?: number; color?: string; fit?: boolean }) {
  const c = useColors();
  const base: TextStyle = { fontFamily: 'Poppins_300Light', fontVariant: ['tabular-nums'], writingDirection: 'ltr', textAlign: 'left' };
  return (
    <RNText numberOfLines={1} adjustsFontSizeToFit={fit} minimumFontScale={0.6} style={{ ...base, fontSize: size, lineHeight: Math.round(size * 1.15), letterSpacing: -size * 0.04, color: color ?? c.ink }}>
      {value}
      {unit ? <RNText style={{ ...base, fontFamily: 'Poppins_400Regular', fontSize: Math.max(11, size * 0.42), letterSpacing: 0, color: c.muted }}>{` ${unit}`}</RNText> : null}
    </RNText>
  );
}
