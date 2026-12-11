-- BUG-005 (QA 2026-12-05): a fuel fill-up with a typo reading (866,000 for 86,600) raised the car with no check, and
-- deleting it left the car there.
-- 1. A fill-up raises the car only within the pace the update screen allows (maxJump in src/lib/odometerScan.ts: 1,000 km
--    a day since the last reading, at least 5,000). A car with no reading yet takes any first one. The cost is still saved.
-- 2. Deleting a fill-up, or lowering its reading, steps the car back like a deleted visit (step_back_reading), and a
--    step-back now also counts the car's other fill-ups.

-- 1 ─── Raise within the pace ─────────────────────────────────────────────────
create or replace function public.fuel_raises_reading() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.vehicles v set current_odometer = new.odometer_reading
   where v.id = new.vehicle_id and v.current_odometer < new.odometer_reading
     and (v.odometer_updated_at is null or new.odometer_reading - v.current_odometer <= (
       with d as (select greatest((now() at time zone 'Africa/Cairo')::date - (v.odometer_updated_at at time zone 'Africa/Cairo')::date, 0) as n)
       select case when v.odometer_unit = 'h' then greatest(100, d.n * 24) else greatest(5000, d.n * 1000) end from d));
  return null;
end $$;
revoke execute on function public.fuel_raises_reading() from public, anon, authenticated;

-- 2 ─── Step back ─────────────────────────────────────────────────────────────
drop function public.step_back_reading(uuid, integer, integer, uuid);
-- p_skip: the visit or fill-up that set the reading. p_since: when it was saved (a visit's is looked up).
create function public.step_back_reading(p_vehicle uuid, p_from integer, p_floor integer, p_skip uuid, p_since timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  since timestamptz := coalesce(p_since, (select x.created_at from public.visits x where x.id = p_skip));
  target integer;
begin
  if coalesce(current_setting('bestim.visit_system', true), '') <> 'on' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  target := greatest(
    coalesce(p_floor, 0),
    (select max(x.odometer) from public.visits x
      where x.vehicle_id = p_vehicle and x.id <> p_skip and x.deleted_at is null and not x.needs_review and x.odometer <= p_from),
    (select max(e.odometer_reading) from public.expenses e
      where e.vehicle_id = p_vehicle and e.id <> p_skip and e.category = 'fuel' and e.odometer_reading <= p_from),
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
revoke execute on function public.step_back_reading(uuid, integer, integer, uuid, timestamptz) from public, anon;
grant execute on function public.step_back_reading(uuid, integer, integer, uuid, timestamptz) to authenticated;

create function public.fuel_steps_back() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.odometer_reading >= old.odometer_reading then return null; end if;
  perform set_config('bestim.visit_system', 'on', true);
  perform public.step_back_reading(old.vehicle_id, old.odometer_reading,
    case when tg_op = 'UPDATE' then new.odometer_reading end, old.id, old.created_at);
  perform set_config('bestim.visit_system', '', true);
  return null;
end $$;
revoke execute on function public.fuel_steps_back() from public, anon, authenticated;

create trigger expenses_fuel_step_back after delete or update of odometer_reading on public.expenses
  for each row when (old.category = 'fuel' and old.odometer_reading is not null)
  execute function public.fuel_steps_back();
