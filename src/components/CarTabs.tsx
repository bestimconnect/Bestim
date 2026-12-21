import { differenceInCalendarDays, parseISO } from 'date-fns';
import { useIsOwner } from '@/lib/session';
import { router } from 'expo-router';
import { type ReactNode } from 'react';
import { View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { Num } from '@/components/home/Num';
import { Ring } from '@/components/Ring';
import { PlateView } from '@/components/Plate';
import { Card, Group, Item, PressableScale, Text } from '@/components/ui';
import { consumption } from '@/lib/fuel';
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
  const owner = useIsOwner(vehicle);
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
        <Tile label={t('vehicles.facts.plate')}>
          {vehicle.plate_number?.trim() ? <View className="flex-row"><PlateView plate={vehicle.plate_number} size="sm" /></View> : <Text variant="label">—</Text>}
        </Tile>
      </View>
      <View className="flex-row gap-3">
        <Tile label={t('vehicles.fuel.label')} value={vehicle.fuel_type === 'petrol' && vehicle.fuel_grade ? t('vehicles.fuel.grade', { n: vehicle.fuel_grade }) : t(`vehicles.fuel.${vehicle.fuel_type as 'diesel'}`, { n: vehicle.fuel_grade })} />
        <Tile label={t('vehicles.gearbox.label')} value={vehicle.transmission ? t(`vehicles.gearbox.${vehicle.transmission as 'manual'}`) : '—'} />
      </View>
      <View className="flex-row gap-3">
        <Tile label={t('fuel.title')} value={fuel ? fuel.average.lPer100.toLocaleString('en-US', { maximumFractionDigits: 1 }) : undefined} unit={fuel ? t('fuel.lPer100') : undefined}>
          {fuel ? null : <Text variant="caption" className="text-muted">{t('vehicles.facts.fuelSoon')}</Text>}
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
      {/* Q177: a quiet red text button at the end of the page, never a big button where "add" usually sits. */}
      {owner ? (
        <PressableScale accessibilityRole="button" onPress={() => router.push({ pathname: '/delete-vehicle', params: { vehicleId: vehicle.id } })} className="min-h-[48px] items-center justify-center">
          <Text variant="label" className="text-danger">{t('vehicles.deleteCar')}</Text>
        </PressableScale>
      ) : null}
      <PressableScale accessibilityRole="button" onPress={() => router.push({ pathname: '/family' as never, params: { vehicleId: vehicle.id } })} className="min-h-[48px] items-center justify-center">
        <Text variant="label" className="text-teal">{t('family.manage')}</Text>
      </PressableScale>
    </>
  );
}
