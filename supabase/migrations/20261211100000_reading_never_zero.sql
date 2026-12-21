-- BUG-001 (QA 2026-12-05): deleting the visit at a car's only reading set the car to 0 km.
-- 1. The reading typed when the car is added is kept as a reading row (keep_odometer_reading fired on update only), and cars
--    that have a reading but no row get one, dated when the car was added.
-- 2. step_back_reading never goes to 0: with nothing lower to step back to, the reading stays.
-- 3. A step-back writes no reading row and removes the deleted visit's own row, so delete + restore no longer adds
--    "0 km" or the same reading twice to the car log. The 0 rows earlier step-backs wrote go (no other path writes a 0:
--    the reading never goes down by hand).

-- 1 ─── The first reading ──────────────────────────────────────────────────
create or replace function public.keep_odometer_reading() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- step_back_reading (the only caller with both switches on) records no row: the deleted visit's row goes instead.
  if coalesce(current_setting('bestim.stepback', true), '') = 'on'
     and coalesce(current_setting('bestim.visit_system', true), '') = 'on' then
    return null;
  end if;
  insert into public.odometer_readings (vehicle_id, user_id, reading) values (new.id, new.user_id, new.current_odometer);
  return null;
end;
$$;
revoke execute on function public.keep_odometer_reading() from public, anon, authenticated;

create trigger keep_first_odometer_reading after insert on public.vehicles
  for each row when (new.odometer_updated_at is not null and new.current_odometer > 0) -- null = added without a reading (Q105)
  execute function public.keep_odometer_reading();

-- Locked cars are read-only (guard_locked refuses the insert); they keep the old behaviour of 2. below.
insert into public.odometer_readings (vehicle_id, user_id, reading, created_at)
select v.id, v.user_id, v.current_odometer, v.created_at
from public.vehicles v
where v.odometer_updated_at is not null and v.current_odometer > 0 and v.locked_at is null
  and not exists (select 1 from public.odometer_readings r where r.vehicle_id = v.id);

delete from public.odometer_readings where reading = 0;

-- 2, 3 ─── Step back ─────────────────────────────────────────────────────────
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
    (select max(r.reading) from public.odometer_readings r where r.vehicle_id = p_vehicle and r.reading < p_from));
  if target = 0 or target >= p_from then return; end if; -- nothing lower holds the car: the reading stays
  perform set_config('bestim.stepback', 'on', true);
  update public.vehicles v set current_odometer = target where v.id = p_vehicle and v.current_odometer = p_from;
  if found then
    delete from public.odometer_readings r where r.vehicle_id = p_vehicle and r.reading = p_from and r.created_at >= since;
  end if;
  perform set_config('bestim.stepback', '', true);
end $$;
