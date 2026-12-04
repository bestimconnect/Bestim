import { differenceInCalendarDays, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { type ReactNode } from 'react';
import { View } from 'react-native';
import { ShieldCheck, Trash2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { Num } from '@/components/home/Num';
import { Ring } from '@/components/Ring';
import { PlateView } from '@/components/Plate';
import { Card, Group, Item, Text } from '@/components/ui';
import { consumption, fuelGap } from '@/lib/fuel';
import { carHealth, STATE_COLOR } from '@/lib/health';
import { useFuelFills, type Part, type Vehicle } from '@/lib/queries';
import { hasReading } from '@/lib/reading';
import { useColors } from '@/lib/theme';

const n = (x: number) => x.toLocaleString('en-US');

/** A read-only info tile (v2): small label, a big thin number or word. Editing happens only from the pencil at the top of the page. */
function Tile({ label, value, unit, children, className = '', onPress }: { label: string; value?: string; unit?: string; children?: ReactNode; className?: string; onPress?: () => void }) {
  return (
    <Card onPress={onPress} className={`min-h-[92px] flex-1 gap-1 p-4 ${className}`}>
      <Text variant="caption" className="text-muted">{label}</Text>
      {value != null ? <Num value={value} unit={unit} size={30} /> : null}
      {children}
    </Card>
  );
}

/** Overview: facts about the car (all read-only), the health ring and fuel use tiles, passport link and delete. */
export function OverviewTab({ vehicle, parts, unit }: { vehicle: Vehicle; parts: Part[]; unit: string }) {
  const { t } = useTranslation();
  const c = useColors();
  const fills = useFuelFills(vehicle.id).data ?? [];
  const fuel = consumption(fills);
  const health = carHealth(parts);
  const hColor = health.score == null ? c.line : health.late ? STATE_COLOR.overdue : health.soon ? STATE_COLOR.soon : STATE_COLOR.ok;
  const days = vehicle.odometer_updated_at ? differenceInCalendarDays(new Date(), parseISO(vehicle.odometer_updated_at)) : null;
  return (
    <>
      <View className="flex-row gap-3">
        <Tile label={t('vehicles.facts.year')} value={String(vehicle.year)} />
        {/* Q170: the reading card opens the same update sheet as Home. */}
        <Tile onPress={() => router.push({ pathname: '/update-odometer', params: { vehicleId: vehicle.id } })} label={t('vehicles.odometer', { unit })} value={hasReading(vehicle) ? n(vehicle.current_odometer) : '—'}>
          <Text variant="caption" className="text-muted" numberOfLines={1}>{days == null ? t('odometer.first') : days === 0 ? t('vehicles.facts.updatedToday') : t('vehicles.facts.updated', { count: days })}</Text>
        </Tile>
      </View>
      {/* Read-only on purpose (VIN, plate): details are edited only from the pencil at the top. */}
      <View className="flex-row gap-3">
        <Tile label={t('vehicles.vin.label')}>
          <Text variant="label" selectable={!!vehicle.vin} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{vehicle.vin || '—'}</Text>
        </Tile>
        <Tile label={t('plate.label')}>
          {vehicle.plate_number?.trim() ? <View className="flex-row"><PlateView plate={vehicle.plate_number} size="sm" /></View> : <Text variant="label">—</Text>}
        </Tile>
      </View>
      <View className="flex-row gap-3">
        <Tile label={t('fuel.title')} value={fuel ? fuel.average.lPer100.toLocaleString('en-US', { maximumFractionDigits: 1 }) : undefined} unit={fuel ? t('fuel.lPer100') : undefined}>
          {fuel ? null : <Text variant="caption" className="text-muted">{t(`fuel.gap.${fuelGap(fills)}`)}</Text>}
        </Tile>
        <Tile label={t('vehicles.dash.health')}>
          {health.score != null ? (
            <View className="flex-row items-center gap-3">
              <Ring value={health.score / 100} color={hColor} size={52} label={String(health.score)} />
              <Text variant="caption" className="flex-1 text-muted">{t('vehicles.dash.counts', { late: health.late, soon: health.soon })}</Text>
            </View>
          ) : (
            <Text variant="caption" className="text-muted">{t('vehicles.facts.noHealth')}</Text>
          )}
        </Tile>
      </View>
      {/* ponytail: the passport row is not in the v2 strip (it is reached from the menu there); kept so the passport stays one tap away. */}
      <Group>
        <Item icon={ShieldCheck} title={t('passport.title')} subtitle={t('passport.sub')} onPress={() => router.push({ pathname: '/passport' as never, params: { id: vehicle.id } })} />
      </Group>
      {/* v2: a white card, the label in danger red and a blush circle with the bin, no chevron. */}
      <Card onPress={() => router.push({ pathname: '/delete-vehicle', params: { vehicleId: vehicle.id } })} accessibilityRole="button" className="min-h-[60px] flex-row items-center gap-3 !rounded-row px-4 py-3">
        <Text variant="label" className="flex-1 text-danger">{t('vehicles.deleteCar')}</Text>
        <View className="h-11 w-11 items-center justify-center rounded-full bg-blush"><Trash2 size={18} color={c.danger} strokeWidth={1.8} /></View>
      </Card>
    </>
  );
}
