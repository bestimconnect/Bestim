-- BUG-006 (QA 2026-12-05): deleting the newest visit stepped the car below a manual reading equal to the visit's
-- (86,600 typed by hand, then a visit at 86,600: delete took the car to 85,000). A reading row equal to the deleted visit's
-- reading that was saved before the visit still holds the car; the visit's own row (saved with it or after) does not.
create or replace function public.step_back_reading(p_vehicle uuid, p_from integer, p_floor integer, p_skip uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  since timestamptz := (select x.created_at from public.visits x where x.id = p_skip);
  target integer;
begin
  if coalesce(current_setting('bestim.visit_system', true), '') <> 'on' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  target := greatest(
    coalesce(p_floor, 0),
    (select max(x.odometer) from public.visits x
      where x.vehicle_id = p_vehicle and x.id <> p_skip and x.deleted_at is null and not x.needs_review and x.odometer <= p_from),
    (select max(r.reading) from public.odometer_readings r where r.vehicle_id = p_vehicle
       and (r.reading < p_from or (r.reading = p_from and r.created_at < since))));
  if target = 0 or target >= p_from then return; end if; -- nothing lower holds the car: the reading stays
  perform set_config('bestim.stepback', 'on', true);
  update public.vehicles v set current_odometer = target where v.id = p_vehicle and v.current_odometer = p_from;
  if found then
    delete from public.odometer_readings r where r.vehicle_id = p_vehicle and r.reading = p_from and r.created_at >= since;
  end if;
  perform set_config('bestim.stepback', '', true);
end $$;
