import type { LucideIcon } from 'lucide-react-native';

import { useColors } from '@/lib/theme';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/** v2 `.chip` (Figma Chip): a paper pill, 12.5 text, small muted icon; selected = ink pill with paper text. `a11y` overrides the spoken label (a filter chip says it clears). */
export function Chip({ label, selected, onPress, icon: Icon, a11y }: { label: string; selected?: boolean; onPress?: () => void; icon?: LucideIcon; a11y?: string }) {
  const c = useColors();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected: !!selected }}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8 }} // ~33 dp pill, 48 dp touch area
      className={`flex-row items-center gap-1.5 self-start rounded-full border px-3 py-2 ${selected ? 'border-ink bg-ink' : 'border-line bg-paper'}`}>
      {Icon ? <Icon size={13} color={selected ? c.paper : c.muted} strokeWidth={1.8} /> : null}
      <Text variant="caption" className={selected ? 'font-medium text-paper' : 'text-ink'} numberOfLines={1}>{label}</Text>
    </PressableScale>
  );
}
