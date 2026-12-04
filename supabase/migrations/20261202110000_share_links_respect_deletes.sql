-- BUG-029: share links kept working after the car or the whole account was deleted.
-- get_share / accept_share now ignore a deleted car or a deleted sender ("share not found" = the app's invalid-link state),
-- and deleting a car or the account ends its pending links (status 'expired'; restoring does not bring them back).
create or replace function public.get_share(token text)
returns table (
  vehicle_id uuid, make text, model text, year integer, nickname text, vehicle_type text,
  log_count bigint, shared_by_name text, includes_expenses boolean, expires_at timestamptz, own boolean,
  removed_records integer
)
language sql stable security definer set search_path = '' as $$
  select v.id, v.make, v.model, v.year, v.nickname, v.vehicle_type,
         (select count(*) from public.maintenance_logs l where l.vehicle_id = v.id),
         p.full_name, s.includes_expenses, s.expires_at, s.shared_by = (select auth.uid()),
         v.removed_records
  from public.vehicle_shares s
  join public.vehicles v on v.id = s.vehicle_id
  join public.profiles p on p.id = s.shared_by
  where s.share_token = token and s.status = 'pending' and s.expires_at > now()
    and v.deleted_at is null and p.deleted_at is null;
$$;

create or replace function public.soft_delete_vehicle(p_vehicle_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  update public.vehicles set deleted_at = now(), is_primary = false
  where id = p_vehicle_id and user_id = me and deleted_at is null;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  update public.vehicle_shares set status = 'expired' where vehicle_id = p_vehicle_id and status = 'pending';
  -- Keep one primary car: the newest remaining one.
  if not exists (select 1 from public.vehicles where user_id = me and is_primary and deleted_at is null) then
    update public.vehicles set is_primary = true
    where id = (select id from public.vehicles where user_id = me and deleted_at is null order by created_at desc limit 1);
  end if;
end $$;

create or replace function public.soft_delete_my_account() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set deleted_at = now() where id = (select auth.uid()) and deleted_at is null;
  update public.vehicle_shares set status = 'expired' where shared_by = (select auth.uid()) and status = 'pending';
$$;

create or replace function public.accept_share(token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.vehicle_shares;
  src public.vehicles;
  new_vehicle uuid;
  new_log uuid;
  r public.maintenance_logs;
begin
  if me is null then raise exception 'not signed in'; end if;
  if coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'guest'; end if;

  select * into s from public.vehicle_shares
  where share_token = token and status = 'pending' and expires_at > now()
  for update;
  if s.id is null then raise exception 'share not found'; end if;
  if s.shared_by = me then raise exception 'own share'; end if;

  select * into src from public.vehicles where id = s.vehicle_id;
  -- A deleted car, or a link from a deleted account, is no longer shared (BUG-029).
  if src.deleted_at is not null or exists (select 1 from public.profiles where id = s.shared_by and deleted_at is not null) then
    raise exception 'share not found';
  end if;

  insert into public.vehicles (user_id, make, model, year, plate_number, color, vin, current_odometer, odometer_unit, nickname, vehicle_type, car_model_id, removed_records, is_primary)
  values (me, src.make, src.model, src.year, null, src.color, null, src.current_odometer, src.odometer_unit, src.nickname, src.vehicle_type, src.car_model_id, src.removed_records,
          not exists (select 1 from public.vehicles where user_id = me))
  returning id into new_vehicle;

  perform set_config('bestim.replaying', 'on', true); -- copies keep their dates and readings (BUG-026)
  for r in select * from public.maintenance_logs where vehicle_id = src.id order by service_date, created_at loop
    insert into public.maintenance_logs (vehicle_id, user_id, service_type_id, title, description, odometer_reading, cost, currency,
                                         service_date, location, source, voice_transcript, parts_replaced, interval_km, interval_months)
    values (new_vehicle, me, r.service_type_id, r.title, r.description, r.odometer_reading,
            case when s.includes_expenses then r.cost end, r.currency,
            r.service_date, r.location, r.source, null, r.parts_replaced, r.interval_km, r.interval_months)
    returning id into new_log;

    -- Keep the history honest: same status and the same correction trail as the original.
    update public.maintenance_logs set status = r.status where id = new_log;
    insert into public.log_corrections (log_id, field_name, old_value, new_value, reason, corrected_at, corrected_by)
    select new_log, c.field_name, c.old_value, c.new_value, c.reason, c.corrected_at, me
    from public.log_corrections c
    where c.log_id = r.id and (s.includes_expenses or c.field_name <> 'cost');
  end loop;
  perform set_config('bestim.replaying', '', true);

  if s.includes_expenses then
    insert into public.expenses (vehicle_id, user_id, category, amount, currency, description, expense_date)
    select new_vehicle, me, e.category, e.amount, e.currency, e.description, e.expense_date
    from public.expenses e where e.vehicle_id = src.id and not e.from_log;
  end if;

  -- The insert trigger may have moved the odometer while replaying logs; the owner's reading is the truth.
  update public.vehicles set current_odometer = src.current_odometer where id = new_vehicle;
  update public.vehicle_shares set status = 'accepted' where id = s.id;
  return new_vehicle;
end;
$$;
