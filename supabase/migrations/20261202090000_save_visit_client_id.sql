-- BUG-010: save_visit accepts an optional client_id made on the phone when the visit is saved, so a save that is retried
-- (offline queue replay, lost answer) never adds the visit twice and never fails on a check the first try passed.
-- Same signature and grants; p->>'id' still means "edit this visit".

create or replace function public.save_visit(p jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_vehicle uuid := (p->>'vehicle_id')::uuid;
  v_date date := coalesce(nullif(p->>'visit_date', '')::date, (now() at time zone 'Africa/Cairo')::date);
  v_km integer := nullif(p->>'odometer', '')::integer;
  car public.vehicles;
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
  if v_km is not null and v_date >= (now() at time zone 'Africa/Cairo')::date
     and car.odometer_updated_at is not null and v_km < car.current_odometer then
    raise exception 'lower_reading' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.visits (id, vehicle_id, visit_date, odometer, workshop_name, workshop_phone, notes, photos)
    values (coalesce(v_client, gen_random_uuid()), v_vehicle, v_date, v_km, nullif(btrim(p->>'workshop_name'), ''), nullif(btrim(p->>'workshop_phone'), ''),
            nullif(btrim(p->>'notes'), ''), coalesce(array(select jsonb_array_elements_text(p->'photos')), '{}'))
    returning id into v_id;
  else
    update public.visits set visit_date = v_date, odometer = v_km,
      workshop_name = nullif(btrim(p->>'workshop_name'), ''), workshop_phone = nullif(btrim(p->>'workshop_phone'), ''),
      notes = nullif(btrim(p->>'notes'), ''), photos = coalesce(array(select jsonb_array_elements_text(p->'photos')), '{}')
    where id = v_id and vehicle_id = v_vehicle;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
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

  -- A tracked job type starts being tracked on this car the first time it is done.
  insert into public.tracked_items (vehicle_id, job_type_id)
  select distinct v_vehicle, jt.id
  from public.jobs jb join public.job_types jt on jt.id = jb.job_type_id
  where jb.visit_id = v_id and jt.tracked
  on conflict (vehicle_id, job_type_id) where job_type_id is not null do nothing;

  perform public.recompute_tracked(v_vehicle);
  perform public.write_visit_expense(v_id);

  if v_km is not null and (v_km > car.current_odometer or car.odometer_updated_at is null) then
    update public.vehicles set current_odometer = v_km where id = v_vehicle and current_odometer <= v_km;
  end if;
  return v_id;
end $$;
