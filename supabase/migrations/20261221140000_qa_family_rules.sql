-- QA logic round: family car rules and plan limits (L-06, L-07, L-08, L-15, L-17, L-18, L-19, L-20).

-- ─── L-08: a family car needs Pro for everyone on it ───
create or replace function public.has_family(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((public.plan_entitlements(p_user) ->> 'family_garage')::boolean, false);
$$;
revoke execute on function public.has_family(uuid) from public, anon, authenticated;

create or replace function public.can_use_vehicle(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vehicles x where x.id = v and x.deleted_at is null
    and (x.user_id = (select auth.uid())
         or (exists (select 1 from public.vehicle_members m where m.vehicle_id = x.id and m.user_id = (select auth.uid()))
             and public.has_family(x.user_id) and public.has_family((select auth.uid())))));
$$;

-- A driver whose car is paused no longer sees it; this says which car and why, so the app can explain.
create function public.paused_family_cars() returns table (vehicle_id uuid, name text, mine boolean)
language sql stable security definer set search_path = '' as $$
  select x.id, coalesce(nullif(trim(x.nickname), ''), concat_ws(' ', x.make, x.model)), not public.has_family((select auth.uid()))
  from public.vehicle_members m join public.vehicles x on x.id = m.vehicle_id
  where m.user_id = (select auth.uid()) and x.deleted_at is null
    and not (public.has_family(x.user_id) and public.has_family((select auth.uid())));
$$;
revoke execute on function public.paused_family_cars() from public, anon;
grant execute on function public.paused_family_cars() to authenticated;
create or replace function public.accept_vehicle_invite(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.vehicle_invites; me uuid := auth.uid(); v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if me is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if (select count(*) from public.invite_failures where user_id = me and at > now() - interval '1 hour') >= 10 then raise exception 'too_many_tries' using errcode = 'P0001'; end if;
  select * into inv from public.vehicle_invites where code_hash = encode(sha256(convert_to(v_code, 'utf8')), 'hex') and used_at is null and expires_at > now() for update;
  if not found then
    insert into public.invite_failures (user_id) values (me);
    raise exception 'bad_code' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.vehicles where id = inv.vehicle_id and (user_id = me or deleted_at is not null)) then raise exception 'bad_code' using errcode = 'P0001'; end if;
  -- L-08: refused before the code is used up, so it still works after subscribing.
  if not public.has_family(me) then raise exception 'not_in_plan' using errcode = 'P0001'; end if;
  if not public.has_family((select user_id from public.vehicles where id = inv.vehicle_id)) then raise exception 'owner_not_in_plan' using errcode = 'P0001'; end if;
  if 1 + (select count(*) from public.vehicle_members where vehicle_id = inv.vehicle_id) >= 5 then raise exception 'family_full' using errcode = 'P0001'; end if;
  insert into public.vehicle_members (vehicle_id, user_id) values (inv.vehicle_id, me) on conflict do nothing;
  update public.vehicle_invites set used_by = me, used_at = now() where id = inv.id;
  return inv.vehicle_id;
end $$;


-- ─── L-20, L-18: records on a car count for its owner; counting is locked so two phones can't both pass ───
create or replace function public.cap_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n bigint;
  col text := coalesce(tg_argv[2], 'user_id');
  owner_id uuid := (to_jsonb(new) ->> col)::uuid;
  cap integer := tg_argv[0]::integer;
  plan_cap integer;
  live text := case when to_jsonb(new) ? 'deleted_at' then ' and deleted_at is null' else '' end
    || case when to_jsonb(new) ? 'copied' then ' and not copied' else '' end;
  mine text := format('%I = $1', col);
begin
  if tg_table_name = 'visits' then
    select user_id into owner_id from public.vehicles where id = (to_jsonb(new) ->> 'vehicle_id')::uuid;
    owner_id := coalesce(owner_id, (to_jsonb(new) ->> 'user_id')::uuid);
    mine := 'vehicle_id in (select id from public.vehicles where user_id = $1)';
  end if;
  plan_cap := case when coalesce(tg_argv[1], '') = '' then null else (public.plan_entitlements(owner_id) ->> tg_argv[1])::integer end;
  cap := least(cap, coalesce(plan_cap, cap));
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || coalesce(owner_id::text, ''), 0));
  execute format('select count(*) from public.%I where %s', tg_table_name, mine) || live into n using owner_id;
  if n >= cap then
    raise exception 'limit reached' using errcode = '54000';
  end if;
  return new;
end $$;

-- ─── L-17: bringing something back is counted like adding it ───
create trigger vehicles_cap_restore before update of deleted_at on public.vehicles for each row
  when (old.deleted_at is not null and new.deleted_at is null) execute function public.cap_rows('25', 'max_cars');
create trigger visits_cap_restore before update of deleted_at on public.visits for each row
  when (old.deleted_at is not null and new.deleted_at is null and new.legacy_log_id is null and not new.copied)
  execute function public.cap_rows('10000', 'max_logs');

-- ─── L-19: a phone with a wrong clock can't date things in the future (kept at Cairo today) ───
create function public.no_future_date() returns trigger language plpgsql set search_path = '' as $$
declare today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if tg_table_name = 'visits' then
    new.visit_date := least(new.visit_date, today);
  else
    new.expense_date := least(new.expense_date, today);
  end if;
  return new;
end $$;
create trigger a_no_future_date before insert or update of visit_date on public.visits for each row execute function public.no_future_date();
create trigger a_no_future_date before insert or update of expense_date on public.expenses for each row execute function public.no_future_date();

-- ─── L-07: deleting an account is not deleting the car. A family car passes to the driver who joined first (one whose
-- plan covers the family car, if any). Cars the owner chose to delete are already soft-deleted and go with the account. ───
create or replace function public.profile_delete_hand_over() returns trigger
language plpgsql security definer set search_path = '' as $$
declare car record; heir uuid;
begin
  for car in select id from public.vehicles where user_id = old.id and deleted_at is null loop
    select m.user_id into heir from public.vehicle_members m join public.profiles p on p.id = m.user_id
      where m.vehicle_id = car.id and p.deleted_at is null
      order by public.has_family(m.user_id) desc, m.added_at limit 1;
    continue when heir is null;
    delete from public.vehicle_members where vehicle_id = car.id and user_id = heir;
    update public.vehicles set user_id = heir, locked_at = null,
      is_primary = not exists (select 1 from public.vehicles o where o.user_id = heir and o.is_primary and o.deleted_at is null)
    where id = car.id;
  end loop;
  perform public.hand_records_to_owner(old.id);
  return old;
end $$;

-- ─── L-06: a receipt stays readable to whoever can use the car its record is on, wherever the file sits ───
-- ponytail: trusts visits.photos; paths are random, so only someone who already saw one could point a record at it.
create function public.receipt_on_my_car(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.visits v where v.deleted_at is null and p_name = any(v.photos) and public.can_use_vehicle(v.vehicle_id));
$$;
revoke execute on function public.receipt_on_my_car(text) from public, anon;
grant execute on function public.receipt_on_my_car(text) to authenticated;
create policy "record receipts read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.receipt_on_my_car(name));

-- Deleting for good removes the person's receipt folder; these files belong to records that stay (other people's cars,
-- or a family car that passes on), so they are kept.
create function public.my_receipts_to_keep() returns setof text
language sql stable security definer set search_path = '' as $$
  select distinct f from public.visits v join public.vehicles c on c.id = v.vehicle_id, unnest(v.photos) f
  where f like (select auth.uid())::text || '/%'
    and (c.user_id <> (select auth.uid())
         or (c.deleted_at is null and exists (select 1 from public.vehicle_members m where m.vehicle_id = c.id)));
$$;
revoke execute on function public.my_receipts_to_keep() from public, anon;
grant execute on function public.my_receipts_to_keep() to authenticated;

-- ─── L-15: the widget's actions refuse a deleted or locked car ───
create or replace function public.widget_action(
  p_key text, p_action text, p_vehicle uuid, p_service uuid default null, p_km integer default null, p_title text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.widget_keys%rowtype;
  v public.vehicles%rowtype;
  st public.service_types%rowtype;
  ti public.tracked_items%rowtype;
  jt public.job_types%rowtype;
  ci public.catalog_items%rowtype;
  last_log public.maintenance_logs%rowtype;
  new_visit uuid;
  new_job uuid;
  arabic boolean;
  today date := (now() at time zone 'Africa/Cairo')::date;
  title text := left(coalesce(nullif(trim(p_title), ''), ''), 120);
begin
  if p_key is null or length(p_key) <> 64 then return jsonb_build_object('error', 'key'); end if;
  select * into k from public.widget_keys where key_hash = extensions.digest(p_key, 'sha256') for update;
  if not found then return jsonb_build_object('error', 'key'); end if;
  if not coalesce((public.plan_entitlements(k.user_id) ->> 'widgets')::boolean, false) then
    return jsonb_build_object('error', 'plan');
  end if;

  if now() - k.window_start > interval '1 hour' then
    k.window_start := now();
    k.window_uses := 0;
  end if;
  if k.window_uses >= 60 then return jsonb_build_object('error', 'limit'); end if;
  update public.widget_keys set window_start = k.window_start, window_uses = k.window_uses + 1, last_used_at = now() where id = k.id;

  select * into v from public.vehicles where id = p_vehicle and user_id = k.user_id and deleted_at is null; -- L-15
  if not found then return jsonb_build_object('error', 'vehicle'); end if;
  if v.locked_at is not null then return jsonb_build_object('error', 'locked'); end if; -- L-15

  if p_action = 'set_km' then
    -- A car with no reading yet takes any first reading (like the app's update screen); after that: up only, at most +5,000.
    if p_km is null or p_km < 0 or (v.odometer_updated_at is not null and (p_km < v.current_odometer or p_km > v.current_odometer + 5000)) then
      return jsonb_build_object('error', 'km');
    end if;
    update public.vehicles set current_odometer = p_km where id = v.id;
    return jsonb_build_object('ok', true, 'km', p_km);
  end if;

  -- ─── v2: a tracked item ───
  if p_action in ('mark_done', 'snooze') then
    select * into ti from public.tracked_items where id = p_service and vehicle_id = v.id;
    if found then
      if p_action = 'snooze' then
        update public.tracked_items set snoozed_until = today + 7 where id = ti.id;
        return jsonb_build_object('ok', true);
      end if;

      -- mark_done: a second tap the same day is a no-op, so a double tap cannot write two visits.
      if exists (
        select 1 from public.visits x join public.jobs j on j.visit_id = x.id
        where x.vehicle_id = v.id and x.visit_date = today and x.source = 'widget' and x.deleted_at is null
          and (j.job_type_id = ti.job_type_id
               or exists (select 1 from public.line_items li where li.job_id = j.id and li.catalog_item_id = ti.catalog_item_id))
      ) then
        return jsonb_build_object('ok', true, 'already', true);
      end if;

      select * into jt from public.job_types where id = ti.job_type_id;
      select * into ci from public.catalog_items where id = ti.catalog_item_id;
      select p.language = 'ar' into arabic from public.profiles p where p.id = k.user_id;
      begin
        insert into public.visits (vehicle_id, user_id, visit_date, odometer, source)
        values (v.id, k.user_id, today, case when v.odometer_updated_at is null then null else v.current_odometer end, 'widget')
        returning id into new_visit;
      exception when sqlstate '54000' then -- the plan's record cap
        return jsonb_build_object('error', 'limit');
      end;
      insert into public.jobs (visit_id, specialist_key, job_type_id, custom_name, sort)
      values (new_visit, coalesce(jt.specialist_key, 'other'), jt.id,
              case when jt.id is null then coalesce(nullif(title, ''), case when arabic then ci.name_ar else ci.name_en end) end, 1)
      returning id into new_job;
      insert into public.line_items (job_id, type, name, total) values (new_job, 'labor', 'مصنعية', 0);
      if ci.id is not null then
        insert into public.line_items (job_id, type, catalog_item_id, name, total) values (new_job, 'part', ci.id, ci.name_ar, 0);
      end if;
      perform public.recompute_tracked(v.id);
      return jsonb_build_object('ok', true);
    end if;
  end if;

  -- ─── v1: a service type (old widgets), unchanged ───
  if p_action in ('mark_done', 'snooze') then
    select * into st from public.service_types where id = p_service and category_id is not null; -- a retired service has no category
    if not found then return jsonb_build_object('error', 'service'); end if;
    if title = '' then
      select case when p.language = 'ar' then st.name_ar else st.name_en end into title from public.profiles p where p.id = k.user_id;
    end if;

    if p_action = 'snooze' then
      delete from public.reminders where vehicle_id = v.id and service_type_id = st.id and status = 'dismissed';
      insert into public.reminders (vehicle_id, user_id, service_type_id, title, status, due_date)
      values (v.id, k.user_id, st.id, title, 'dismissed', today + 7);
      return jsonb_build_object('ok', true);
    end if;

    -- mark_done: a second tap the same day is a no-op, so a double tap cannot write two logs.
    if exists (
      select 1 from public.maintenance_logs
      where vehicle_id = v.id and service_type_id = st.id and service_date = today and details ->> 'from_widget' = 'true'
    ) then
      return jsonb_build_object('ok', true, 'already', true);
    end if;
    select * into last_log from public.maintenance_logs
      where vehicle_id = v.id and service_type_id = st.id order by service_date desc, created_at desc limit 1;
    insert into public.maintenance_logs
      (vehicle_id, user_id, service_type_id, title, odometer_reading, service_date, source, interval_km, interval_months, parts_replaced, details)
    values
      (v.id, k.user_id, st.id, title,
       case when v.odometer_updated_at is null then null else v.current_odometer end, -- no reading yet: do not log a false 0
       today, 'manual',
       coalesce(last_log.interval_km, st.default_interval_km), coalesce(last_log.interval_months, st.default_interval_months),
       '[]'::jsonb, '{"from_widget": true}'::jsonb);
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('error', 'action');
end $$;
