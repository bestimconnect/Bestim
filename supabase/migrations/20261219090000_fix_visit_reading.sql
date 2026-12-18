-- R3-021: "Review reading > Type it myself" could not change the visit's reading. One function: the owner gives the right
-- reading for a flagged visit, the flag clears, and the car's reading moves up if this one is higher (same as confirm_visit_reading).
create or replace function public.fix_visit_reading(p_visit_id uuid, p_km integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.visits;
begin
  if p_km is null or p_km <= 0 or p_km > 9999999 then raise exception 'bad_reading' using errcode = '22023'; end if;
  perform set_config('bestim.visit_system', 'on', true); -- the 24-hour guard is for edits from the API; this function is the allowed path
  update public.visits set odometer = p_km, needs_review = false
  where id = p_visit_id and user_id = (select auth.uid()) and deleted_at is null and needs_review
    and vehicle_id in (select id from public.vehicles where deleted_at is null)
  returning * into v;
  perform set_config('bestim.visit_system', '', true);
  if v.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  update public.vehicles set current_odometer = p_km where id = v.vehicle_id and current_odometer < p_km;
end $$;
revoke execute on function public.fix_visit_reading(uuid, integer) from public, anon;
grant execute on function public.fix_visit_reading(uuid, integer) to authenticated;
