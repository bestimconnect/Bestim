-- Q170 (UX #85, PATH-3.5): a reading typed by hand can be corrected from the update sheet for 24 hours ("صحّح آخر قراءة"),
-- to any value not below the highest reading on a saved record (visit, log or fuel fill-up). After 24 hours Q101 stands.
-- Lowering goes through the same 'bestim.stepback' switch guard_odometer already honours (save_visit_v3).
-- The wrong reading's history rows from the last 24 hours go too, so the Car log doesn't keep the typo.
create or replace function public.correct_reading(p_vehicle uuid, p_km integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.vehicles%rowtype;
  floor_km integer;
begin
  select * into v from public.vehicles where id = p_vehicle and user_id = (select auth.uid()) and deleted_at is null;
  if not found then raise exception 'not_found' using errcode = '42501'; end if;
  if p_km is null or p_km < 0 or p_km > 9999999 then raise exception 'bad_reading' using errcode = '22023'; end if;
  if v.odometer_updated_at is null or v.odometer_updated_at < now() - interval '24 hours' then
    raise exception 'correction_closed' using errcode = '42501';
  end if;
  select greatest(
    (select max(l.odometer_reading) from public.maintenance_logs l where l.vehicle_id = v.id),
    (select max(s.odometer) from public.visits s where s.vehicle_id = v.id and s.deleted_at is null),
    (select max(e.odometer_reading) from public.expenses e where e.vehicle_id = v.id)
  ) into floor_km;
  if p_km < coalesce(floor_km, 0) then raise exception 'lower_reading'; end if;
  perform set_config('bestim.stepback', 'on', true);
  update public.vehicles set current_odometer = p_km where id = v.id;
  perform set_config('bestim.stepback', '', true);
  delete from public.odometer_readings r
   where r.vehicle_id = v.id and r.reading > p_km and r.created_at > now() - interval '24 hours';
end $$;
revoke execute on function public.correct_reading(uuid, integer) from public, anon;
grant execute on function public.correct_reading(uuid, integer) to authenticated;
