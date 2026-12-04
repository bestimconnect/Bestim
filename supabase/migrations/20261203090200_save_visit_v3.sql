-- Record book v2 (docs/RECORD-BOOK-V2-DESIGN.md 3.2), migration 3: visits follow the v1 record rules (Q98–Q101, Q149, Q155).
-- save_visit (same signature, same grants; BUG-010 client_id replay unchanged) now also:
--   * p.source: 'voice' or 'manual' (default) for the admin stats.
--   * per job: interval_km / interval_months = this car's interval for that job (a tracked item is created or updated).
--   * the 24-hour rule: editing a visit older than 24 hours needs p.reason (error needs_reason, as correct_log) and writes a
--     visit_corrections row with the visit before and after (visit_snapshot). Inside 24 hours: free, no row.
--   * needs_review on a new visit whose reading looks wrong (same rule as log_odometer: below an earlier reading, or more
--     than 1,000 km a day since the previous one); such a visit does not move the car's reading. confirm_visit_reading()
--     clears it. As with logs, an edit keeps the flag.
--   * the lower_reading check (a visit dated today below the car's reading) applies to new visits only, like
--     guard_log_reading; an edit that lowers the reading of the visit that set the car's reading steps the car back.
-- soft_delete_visit: also counts a visit older than a day in removed_records (Q155) and steps the reading back if this visit
-- set it (as log_removed). restore_visit takes both back.

-- The visit as save_visit takes it, without ids or timestamps: what a correction keeps (before / after).
create function public.visit_snapshot(p_visit_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'visit_date', v.visit_date, 'odometer', v.odometer, 'workshop_name', v.workshop_name, 'workshop_phone', v.workshop_phone,
    'notes', v.notes, 'photos', to_jsonb(v.photos),
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'specialist_key', j.specialist_key, 'specialist_name', j.specialist_name, 'job_type_id', j.job_type_id,
        'custom_name', j.custom_name, 'position', j.position, 'notes', j.notes,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'type', li.type, 'catalog_item_id', li.catalog_item_id, 'name', li.name, 'qty', li.qty, 'unit', li.unit,
            'unit_price', li.unit_price, 'total', li.total, 'brand', li.brand, 'origin', li.origin, 'condition', li.condition,
            'part_number', li.part_number, 'warranty_months', li.warranty_months)
            order by li.type, li.name, li.total, li.qty, li.brand, li.part_number)
          from public.line_items li where li.job_id = j.id), '[]'::jsonb))
        order by j.sort)
      from public.jobs j where j.visit_id = v.id), '[]'::jsonb))
  from public.visits v where v.id = p_visit_id;
$$;

-- Step the car's reading back when the visit that set it is lowered or deleted (Q101): to the highest of p_floor, the other
-- live visits that are not under review, and the readings saved below p_from (log_removed's formula). Only from our own
-- functions: they set bestim.visit_system, which the API cannot.
create function public.step_back_reading(p_vehicle uuid, p_from integer, p_floor integer, p_skip uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('bestim.visit_system', true), '') <> 'on' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform set_config('bestim.stepback', 'on', true);
  update public.vehicles v set current_odometer = greatest(
      coalesce(p_floor, 0),
      coalesce((select max(x.odometer) from public.visits x
                where x.vehicle_id = p_vehicle and x.id <> p_skip and x.deleted_at is null and not x.needs_review), 0),
      coalesce((select max(r.reading) from public.odometer_readings r where r.vehicle_id = p_vehicle and r.reading < p_from), 0))
  where v.id = p_vehicle and v.current_odometer = p_from;
  perform set_config('bestim.stepback', '', true);
end $$;

create or replace function public.save_visit(p jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_vehicle uuid := (p->>'vehicle_id')::uuid;
  v_date date := coalesce(nullif(p->>'visit_date', '')::date, (now() at time zone 'Africa/Cairo')::date);
  v_km integer := nullif(p->>'odometer', '')::integer;
  v_source text := case when p->>'source' = 'voice' then 'voice' else 'manual' end;
  v_reason text := nullif(btrim(p->>'reason'), '');
  car public.vehicles;
  old_v public.visits;
  v_before jsonb;
  v_after jsonb;
  v_review boolean := false;
  prev_reading integer;
  prev_date date;
  max_before integer;
  car_at date;
  j jsonb;
  j_ord bigint;
  new_job uuid;
begin
  -- A save queued on the phone carries client_id. If an earlier try already landed (its answer was lost), hand that visit back
  -- instead of adding it twice or failing a check the first try already passed (BUG-010).
  if v_id is null and v_client is not null and exists (select 1 from public.visits where id = v_client) then
    return v_client;
  end if;
  if jsonb_typeof(p->'jobs') is distinct from 'array' or jsonb_array_length(p->'jobs') = 0 then
    raise exception 'jobs_required' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p->'jobs') jj
    where (select count(*) from jsonb_array_elements(coalesce(jj->'items', '[]')) x where x->>'type' = 'labor') <> 1
  ) then
    raise exception 'labor_required' using errcode = 'P0001';
  end if;

  select * into car from public.vehicles where id = v_vehicle and deleted_at is null; -- RLS: own cars only
  if car.id is null then raise exception 'not found' using errcode = 'P0002'; end if;

  if v_id is not null then
    select * into old_v from public.visits where id = v_id and vehicle_id = v_vehicle; -- RLS: own, live
    if old_v.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
    if old_v.created_at < now() - interval '24 hours' then v_before := public.visit_snapshot(v_id); end if;
    v_review := old_v.needs_review; -- as with logs, an edit keeps the flag
  else
    if v_km is not null and v_date >= (now() at time zone 'Africa/Cairo')::date
       and car.odometer_updated_at is not null and v_km < car.current_odometer then
      raise exception 'lower_reading' using errcode = 'P0001';
    end if;
    -- needs_review: log_odometer's rule over this car's live visits and its own reading.
    if v_km is not null then
      select x.odometer, x.visit_date into prev_reading, prev_date from public.visits x
      where x.vehicle_id = v_vehicle and x.odometer is not null and x.visit_date <= v_date and x.deleted_at is null
      order by x.visit_date desc, x.created_at desc limit 1;
      select max(x.odometer) into max_before from public.visits x
      where x.vehicle_id = v_vehicle and x.visit_date <= v_date and x.deleted_at is null;
      car_at := car.odometer_updated_at::date;
      if car_at <= v_date and (prev_date is null or car_at >= prev_date) then
        prev_reading := car.current_odometer;
        prev_date := car_at;
        max_before := greatest(max_before, car.current_odometer);
      end if;
      v_review := coalesce(v_km < max_before, false)
        or coalesce((v_km - prev_reading)::numeric / greatest(v_date - prev_date, 1) > case when car.odometer_unit = 'h' then 24 else 1000 end, false);
    end if;
  end if;

  perform set_config('bestim.visit_system', 'on', true); -- lets needs_review through guard_system_columns
  if v_id is null then
    insert into public.visits (id, vehicle_id, visit_date, odometer, workshop_name, workshop_phone, notes, photos, source, needs_review)
    values (coalesce(v_client, gen_random_uuid()), v_vehicle, v_date, v_km, nullif(btrim(p->>'workshop_name'), ''), nullif(btrim(p->>'workshop_phone'), ''),
            nullif(btrim(p->>'notes'), ''), coalesce(array(select jsonb_array_elements_text(p->'photos')), '{}'), v_source, v_review)
    returning id into v_id;
  else
    update public.visits set visit_date = v_date, odometer = v_km,
      workshop_name = nullif(btrim(p->>'workshop_name'), ''), workshop_phone = nullif(btrim(p->>'workshop_phone'), ''),
      notes = nullif(btrim(p->>'notes'), ''), photos = coalesce(array(select jsonb_array_elements_text(p->'photos')), '{}')
    where id = v_id and vehicle_id = v_vehicle;
    delete from public.jobs where visit_id = v_id;
  end if;

  for j, j_ord in select e, o from jsonb_array_elements(p->'jobs') with ordinality as t(e, o) loop
    insert into public.jobs (visit_id, specialist_key, specialist_name, job_type_id, custom_name, position, notes, sort)
    values (v_id, coalesce(j->>'specialist_key', 'other'), nullif(btrim(j->>'specialist_name'), ''),
            nullif(j->>'job_type_id', '')::uuid, nullif(btrim(j->>'custom_name'), ''), nullif(j->>'position', ''),
            nullif(btrim(j->>'notes'), ''), j_ord)
    returning id into new_job;

    insert into public.line_items (job_id, type, catalog_item_id, name, qty, unit, unit_price, total,
                                   brand, origin, condition, part_number, warranty_months)
    select new_job, x->>'type', nullif(x->>'catalog_item_id', '')::uuid,
           coalesce(nullif(btrim(x->>'name'), ''), ci.name_ar, x->>'type'),
           coalesce(nullif(x->>'qty', '')::numeric, 1), nullif(x->>'unit', ''), nullif(x->>'unit_price', '')::numeric,
           coalesce(nullif(x->>'total', '')::numeric,
                    coalesce(nullif(x->>'qty', '')::numeric, 1) * nullif(x->>'unit_price', '')::numeric, 0),
           nullif(btrim(x->>'brand'), ''), nullif(x->>'origin', ''), nullif(x->>'condition', ''),
           nullif(btrim(x->>'part_number'), ''), nullif(x->>'warranty_months', '')::smallint
    from jsonb_array_elements(coalesce(j->'items', '[]')) x
    left join public.catalog_items ci on ci.id = nullif(x->>'catalog_item_id', '')::uuid;
  end loop;

  -- The 24-hour rule (Q149): after a day, a change needs a reason and keeps the visit as it was.
  if v_before is not null then
    v_after := public.visit_snapshot(v_id);
    if v_after is distinct from v_before then
      if v_reason is null then raise exception 'needs_reason' using errcode = 'P0001'; end if;
      insert into public.visit_corrections (visit_id, reason, before, after) values (v_id, left(v_reason, 500), v_before, v_after);
    end if;
  end if;

  -- An interval given with a job (voice "every 6 months", the schedule sheet) is this car's interval for that job.
  insert into public.tracked_items (vehicle_id, job_type_id, interval_km, interval_months)
  select distinct on (x.jt) v_vehicle, x.jt, x.km, x.months
  from (select nullif(e->>'job_type_id', '')::uuid as jt, nullif(e->>'interval_km', '')::integer as km,
               nullif(e->>'interval_months', '')::integer as months, o
        from jsonb_array_elements(p->'jobs') with ordinality as t(e, o)) x
  where x.jt is not null and (x.km is not null or x.months is not null)
  order by x.jt, x.o desc
  on conflict (vehicle_id, job_type_id) where job_type_id is not null do update
    set interval_km = coalesce(excluded.interval_km, public.tracked_items.interval_km),
        interval_months = coalesce(excluded.interval_months, public.tracked_items.interval_months);

  -- A tracked job type starts being tracked on this car the first time it is done.
  insert into public.tracked_items (vehicle_id, job_type_id)
  select distinct v_vehicle, jt.id
  from public.jobs jb join public.job_types jt on jt.id = jb.job_type_id
  where jb.visit_id = v_id and jt.tracked
  on conflict (vehicle_id, job_type_id) where job_type_id is not null do nothing;

  perform public.recompute_tracked(v_vehicle);
  perform public.write_visit_expense(v_id);

  -- The car's reading: an edit that lowers the visit that set it steps the car back (Q101); otherwise up only, never from a
  -- reading under review.
  if old_v.id is not null and old_v.odometer is not null and (v_km is null or v_km < old_v.odometer) then
    perform public.step_back_reading(v_vehicle, old_v.odometer, v_km, v_id);
  elsif v_km is not null and not v_review and (v_km > car.current_odometer or car.odometer_updated_at is null) then
    update public.vehicles set current_odometer = v_km where id = v_vehicle and current_odometer <= v_km;
  end if;
  perform set_config('bestim.visit_system', '', true);
  return v_id;
end $$;

-- ─── Delete / restore (soft, 30 days) ───────────────────────────────────────
create or replace function public.soft_delete_visit(p_visit_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.visits;
begin
  update public.visits set deleted_at = now()
  where id = p_visit_id and user_id = (select auth.uid()) and deleted_at is null
  returning * into v;
  if v.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  delete from public.expenses where visit_id = v.id;
  -- Q155: a record removed after its first day counts in "records removed".
  if v.created_at < now() - interval '24 hours' then
    update public.vehicles set removed_records = removed_records + 1 where id = v.vehicle_id;
  end if;
  if v.odometer is not null then
    perform set_config('bestim.visit_system', 'on', true);
    perform public.step_back_reading(v.vehicle_id, v.odometer, 0, v.id);
    perform set_config('bestim.visit_system', '', true);
  end if;
  perform public.recompute_tracked(v.vehicle_id);
end $$;

create or replace function public.restore_visit(p_visit_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
  was timestamptz;
begin
  select deleted_at into was from public.visits where id = p_visit_id and user_id = (select auth.uid());
  update public.visits set deleted_at = null
  where id = p_visit_id and user_id = (select auth.uid()) and deleted_at > now() - interval '30 days'
    and vehicle_id in (select id from public.vehicles where deleted_at is null)
  returning * into v;
  if v.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  -- Q155: it was counted when deleted after its first day; back, it no longer counts.
  if v.created_at < was - interval '24 hours' then
    update public.vehicles set removed_records = greatest(removed_records - 1, 0) where id = v.vehicle_id;
  end if;
  if v.odometer is not null and not v.needs_review then
    update public.vehicles set current_odometer = v.odometer where id = v.vehicle_id and current_odometer < v.odometer;
  end if;
  perform public.write_visit_expense(v.id);
  perform public.recompute_tracked(v.vehicle_id);
end $$;

-- ─── "The reading is right" on a visit under review ─────────────────────────
create function public.confirm_visit_reading(p_visit_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.visits;
begin
  update public.visits set needs_review = false
  where id = p_visit_id and user_id = (select auth.uid()) and deleted_at is null
    and vehicle_id in (select id from public.vehicles where deleted_at is null)
  returning * into v;
  if v.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if v.odometer is not null then
    update public.vehicles set current_odometer = v.odometer where id = v.vehicle_id and current_odometer < v.odometer;
  end if;
end $$;

revoke execute on function public.visit_snapshot(uuid), public.step_back_reading(uuid, integer, integer, uuid),
  public.confirm_visit_reading(uuid) from public, anon;
grant execute on function public.visit_snapshot(uuid), public.step_back_reading(uuid, integer, integer, uuid),
  public.confirm_visit_reading(uuid) to authenticated;
