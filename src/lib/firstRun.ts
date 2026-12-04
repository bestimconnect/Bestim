import { hasReading } from './reading';
import { useCurrentVehicle } from './queries';
import { useVisits } from './services';

/**
 * Q125: where the current car is on its first run: no reading yet, a reading but no records, or under way (`started`).
 * Both flags are false until the records have loaded. Records = visits, so a car logged only by hand counts too (UX #116);
 * every old log has a visit copy (log_to_visit), so no car that had started goes back to "empty".
 */
export function useFirstRun() {
  const { vehicle } = useCurrentVehicle();
  const visits = useVisits(vehicle?.id).data;
  const reading = !!vehicle && hasReading(vehicle);
  return { vehicle, reading, empty: !!vehicle && visits != null && visits.length === 0, started: visits != null && visits.length > 0 };
}
