import { router } from 'expo-router';

import i18n from './i18n';
import { queryClient } from './queryClient';
import type { Vehicle } from './queries';
import { sheet } from './sheet';
import { useLogDraft } from '@/stores/logDraft';
import { useSettings } from '@/stores/settingsStore';

/** Q105: a car added without its first reading has `odometer_updated_at` null (current_odometer stays 0, so a real 0 is still possible). */
export const hasReading = (v: Pick<Vehicle, 'odometer_updated_at'>) => v.odometer_updated_at != null;

type CaptureParams = { vehicleId?: string; trackedId?: string; jobId?: string; serviceTypeId?: string }; // serviceTypeId: old links, mapped to a job by add-record

/** BUG-003: no car yet, so nothing can be saved: say so and offer Add car (the open form stays underneath). */
export function askForCar() {
  const t = i18n.t.bind(i18n);
  sheet(t('reading.noCar.title'), undefined, [
    { text: t('reading.noCar.add'), onPress: () => router.push({ pathname: '/add-vehicle', params: { mode: 'extra' } }) },
    { text: t('reading.prompt.later'), style: 'cancel' },
  ]);
}

/** Runs `go` for the car, or first asks for a car (BUG-003) or its opening reading (Q105). */
function withReading(params: CaptureParams | undefined, go: (carId?: string) => void, then: Then) {
  const cars = queryClient.getQueryData<Vehicle[]>(['vehicles']) ?? [];
  const id = params?.vehicleId ?? useSettings.getState().currentVehicleId;
  const car = cars.find((v) => v.id === id) ?? cars[0];
  if (!car) return askForCar();
  if (hasReading(car)) return go(car.id);
  const t = i18n.t.bind(i18n);
  sheet(t('reading.prompt.title'), undefined, [
    // UX-13: once the reading is saved, the record the owner started opens (update-odometer calls resumeRecord).
    { text: t('reading.prompt.add'), onPress: () => router.push({ pathname: '/update-odometer', params: defined({ ...params, vehicleId: car.id, then }) }) },
    { text: t('reading.prompt.later'), style: 'cancel' },
  ]);
}

/** Every way into a new record: the voice sheet, idle until tapped, with a type-instead link (straight to the form when a part is already chosen). */
export function openCapture(params?: CaptureParams) {
  withReading(params, (carId) => resumeRecord('voice', { ...params, vehicleId: params?.vehicleId ?? carId }), 'voice');
}

/** The by-hand ladder (the fan's pencil): find a job, quick form, details, more jobs (flow 14). Fuel and other running costs stay on /capture. */
export function openManual(params?: CaptureParams) {
  withReading(params, () => resumeRecord('manual', params), 'manual');
}

type Then = 'voice' | 'manual';
const defined = (p: Record<string, string | undefined>) => Object.fromEntries(Object.entries(p).filter(([, v]) => v != null)) as Record<string, string>;
/** Opens the record form without the reading check: the car has one (or just got it on update-odometer, before the cache refetched). */
export function resumeRecord(then: Then, params?: CaptureParams) {
  if (then === 'manual' || params?.trackedId || params?.jobId || params?.serviceTypeId) return router.push({ pathname: '/add-record', params: defined({ ...params }) });
  useLogDraft.getState().reset({ vehicleId: params?.vehicleId ?? null });
  router.push('/capture/voice');
}
