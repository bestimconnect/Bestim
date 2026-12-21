import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Chip, Text } from '@/components/ui';

export type FuelType = 'petrol' | 'diesel' | 'hybrid' | 'ev';
export type Transmission = 'manual' | 'automatic';
export type Specs = { fuelType: FuelType; fuelGrade: number | null; transmission: Transmission | null };
/** A new petrol car starts at 92 (Ahmed, round 1.3); the gearbox starts empty, a wrong guess is worse than none. */
export const DEFAULT_SPECS: Specs = { fuelType: 'petrol', fuelGrade: 92, transmission: null };

const GRADES = [80, 92, 95] as const;
const OTHER: FuelType[] = ['diesel', 'hybrid', 'ev'];

/** Petrol 80 / 92 / 95 (a petrol car) or diesel / hybrid / electric, and manual / automatic. Used when adding and editing a car. */
export function CarSpecs({ value, onChange }: { value: Specs; onChange: (v: Specs) => void }) {
  const { t } = useTranslation();
  return (
    <View className="gap-3">
      <View className="gap-1.5">
        <Text variant="caption" className="text-muted">{t('vehicles.fuel.label')}</Text>
        <View className="flex-row flex-wrap gap-2">
          {GRADES.map((g) => (
            <Chip key={g} label={t('vehicles.fuel.grade', { n: g })} selected={value.fuelType === 'petrol' && value.fuelGrade === g} onPress={() => onChange({ ...value, fuelType: 'petrol', fuelGrade: g })} />
          ))}
          {OTHER.map((f) => (
            <Chip key={f} label={t(`vehicles.fuel.${f}`)} selected={value.fuelType === f} onPress={() => onChange({ ...value, fuelType: f, fuelGrade: f === 'hybrid' ? (value.fuelGrade ?? 92) : null })} />
          ))}
        </View>
      </View>
      <View className="gap-1.5">
        <Text variant="caption" className="text-muted">{t('vehicles.gearbox.label')}</Text>
        <View className="flex-row flex-wrap gap-2">
          {(['manual', 'automatic'] as const).map((g) => (
            <Chip key={g} label={t(`vehicles.gearbox.${g}`)} selected={value.transmission === g} onPress={() => onChange({ ...value, transmission: g })} />
          ))}
        </View>
      </View>
    </View>
  );
}
