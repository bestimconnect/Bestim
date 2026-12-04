-- Record book v2 (docs/RECORD-BOOK-V2-DESIGN.md 3.5), migration 5: the widget's buttons work on tracked items.
-- Same signature and grants. p_service is now either
--   * a tracked item of the car (snapshots written by the new app): mark_done writes a visit (source 'widget', today, the
--     car's reading) with one job and labor 0, once per tracked item per day (Q115); snooze sets tracked_items.snoozed_until;
--   * a service type (widgets of old builds, or a snapshot not yet rewritten): the code below the new branch, unchanged
--     from 20261104090000_db_hardening.sql. The log it writes reaches visits through the log_to_visit trigger.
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

  select * into v from public.vehicles where id = p_vehicle and user_id = k.user_id;
  if not found then return jsonb_build_object('error', 'vehicle'); end if;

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
revoke all on function public.widget_action(text, text, uuid, uuid, integer, text) from public;
grant execute on function public.widget_action(text, text, uuid, uuid, integer, text) to anon, authenticated;
