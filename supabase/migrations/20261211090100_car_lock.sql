-- Q183/Q184: Basic allows 1 car; when a plan ends with more cars than it allows, the owner picks the cars they keep
-- and the rest are locked: read-only, data kept, unlocked again as soon as the plan allows them.

-- 1 ─── Plan data (D-122: Pro shows the server's real voice cap) ─────────────────────────
update public.plans set entitlements = jsonb_set(entitlements, '{max_cars}', '1') where id = 'basic';
update public.plans set entitlements = jsonb_set(entitlements, '{voice_per_day}', '20') where id = 'pro';

-- 2 ─── Row caps count only live rows (soft-deleted cars no longer use up the limit) ─────
create or replace function public.cap_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n bigint;
  col text := coalesce(tg_argv[2], 'user_id');
  owner_id uuid := (to_jsonb(new) ->> col)::uuid;
  cap integer := tg_argv[0]::integer;
  plan_cap integer := case when coalesce(tg_argv[1], '') = '' then null
                           else (public.plan_entitlements(owner_id) ->> tg_argv[1])::integer end;
  live text := case when to_jsonb(new) ? 'deleted_at' then ' and deleted_at is null' else '' end;
begin
  cap := least(cap, coalesce(plan_cap, cap));
  execute format('select count(*) from public.%I where %I = $1', tg_table_name, col) || live into n using owner_id;
  if n >= cap then
    raise exception 'limit reached' using errcode = '54000';
  end if;
  return new;
end $$;
revoke execute on function public.cap_rows() from public, anon, authenticated;

-- 3 ─── Locked cars ──────────────────────────────────────────────────────────────────────
alter table public.vehicles add column locked_at timestamptz;

-- A locked car is read-only: no new or changed records, readings, reminders or shares; the car itself can only be
-- unlocked (or deleted). Errors with "vehicle_locked" so the app can open the plan sheet.
create function public.guard_locked_vehicle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  vid uuid := case when tg_op = 'DELETE' then (to_jsonb(old) ->> 'vehicle_id')::uuid else (to_jsonb(new) ->> 'vehicle_id')::uuid end;
begin
  if tg_table_name = 'vehicles' then
    -- Still locked and not being deleted or restored: refused.
    if old.locked_at is not null and new.locked_at is not null and new.deleted_at is not distinct from old.deleted_at then
      raise exception 'vehicle_locked' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if exists (select 1 from public.vehicles where id = vid and locked_at is not null) then
    raise exception 'vehicle_locked' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function public.guard_locked_vehicle() from public, anon, authenticated;

create trigger guard_locked before update on public.vehicles
  for each row execute function public.guard_locked_vehicle();
do $$
declare t text;
begin
  foreach t in array array['visits', 'maintenance_logs', 'expenses', 'odometer_readings', 'reminders', 'tracked_items', 'vehicle_shares'] loop
    execute format('create trigger guard_locked before insert or update on public.%I for each row execute function public.guard_locked_vehicle()', t);
  end loop;
end $$;

-- The caller's lock state, unlocking every car the plan allows again. Called by the app on open.
-- need_choice: more unlocked cars than the plan allows → the app shows the pick-your-car screen.
create function public.vehicle_lock_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  max_cars integer := (public.plan_entitlements(uid) ->> 'max_cars')::integer;
  live integer;
  open_cars integer;
begin
  select count(*), count(*) filter (where locked_at is null) into live, open_cars
    from public.vehicles where user_id = uid and deleted_at is null;
  if max_cars is null or live <= max_cars then
    update public.vehicles set locked_at = null where user_id = uid and locked_at is not null;
    return jsonb_build_object('max_cars', max_cars, 'need_choice', false);
  end if;
  return jsonb_build_object('max_cars', max_cars, 'need_choice', open_cars > max_cars);
end $$;

-- The owner keeps p_keep (as many cars as the plan allows); every other live car is locked.
create function public.keep_vehicles(p_keep uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  max_cars integer := (public.plan_entitlements(uid) ->> 'max_cars')::integer;
  n integer := coalesce(array_length(p_keep, 1), 0);
begin
  if uid is null then raise exception 'not signed in'; end if;
  if n = 0 or (max_cars is not null and n > max_cars) then
    raise exception 'keep between 1 and % cars', max_cars using errcode = '22023';
  end if;
  if (select count(*) from public.vehicles where user_id = uid and deleted_at is null and id = any (p_keep)) <> n then
    raise exception 'not your car' using errcode = '42501';
  end if;
  update public.vehicles
    set locked_at = case when id = any (p_keep) then null else coalesce(locked_at, now()) end
    where user_id = uid and deleted_at is null
      and (id = any (p_keep)) = (locked_at is not null); -- only the cars whose state changes
end $$;

revoke execute on function public.vehicle_lock_state(), public.keep_vehicles(uuid[]) from public, anon;
grant execute on function public.vehicle_lock_state(), public.keep_vehicles(uuid[]) to authenticated;
