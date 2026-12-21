-- QA logic L-03: records that arrive with a shared car (accept_share) don't count against the buyer's record limit,
-- so a Basic buyer can receive a long history. The car itself still counts (the app offers Pro).
alter table public.visits add column copied boolean not null default false;

-- Only accept_share may mark a record as copied (it sets bestim.replaying); nobody can set it to dodge the limit.
create function public.guard_copied() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('bestim.replaying', true), '') <> 'on' then
    new.copied := case when tg_op = 'UPDATE' then old.copied else false end;
  end if;
  return new;
end $$;
create trigger guard_copied before insert or update of copied on public.visits for each row execute function public.guard_copied();

drop trigger visits_cap on public.visits;
create trigger visits_cap before insert on public.visits for each row when (new.legacy_log_id is null and not new.copied)
  execute function public.cap_rows('10000', 'max_logs');

create or replace function public.cap_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n bigint;
  col text := coalesce(tg_argv[2], 'user_id');
  owner_id uuid := (to_jsonb(new) ->> col)::uuid;
  cap integer := tg_argv[0]::integer;
  plan_cap integer := case when coalesce(tg_argv[1], '') = '' then null
                           else (public.plan_entitlements(owner_id) ->> tg_argv[1])::integer end;
  live text := case when to_jsonb(new) ? 'deleted_at' then ' and deleted_at is null' else '' end
    || case when to_jsonb(new) ? 'copied' then ' and not copied' else '' end;
begin
  cap := least(cap, coalesce(plan_cap, cap));
  execute format('select count(*) from public.%I where %I = $1', tg_table_name, col) || live into n using owner_id;
  if n >= cap then
    raise exception 'limit reached' using errcode = '54000';
  end if;
  return new;
end $$;

create or replace function public.accept_share(token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.vehicle_shares;
  src public.vehicles;
  new_vehicle uuid;
  new_visit uuid;
  new_job uuid;
  r public.visits;
  j public.jobs;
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
  for r in select * from public.visits where vehicle_id = src.id and deleted_at is null order by visit_date, created_at loop
    insert into public.visits (vehicle_id, user_id, visit_date, odometer, workshop_name, workshop_phone, notes, photos,
                               legacy_log_id, source, needs_review, created_at, copied)
    values (new_vehicle, me, r.visit_date, r.odometer, r.workshop_name, null, r.notes, '{}',
            null, r.source, r.needs_review, r.created_at, true)
    returning id into new_visit;

    for j in select * from public.jobs where visit_id = r.id order by sort loop
      insert into public.jobs (visit_id, specialist_key, specialist_name, job_type_id, custom_name, position, notes, sort)
      values (new_visit, j.specialist_key, j.specialist_name, j.job_type_id, j.custom_name, j.position, j.notes, j.sort)
      returning id into new_job;
      insert into public.line_items (job_id, type, catalog_item_id, name, qty, unit, unit_price, total, brand, origin, condition,
                                     part_number, warranty_months)
      select new_job, li.type, li.catalog_item_id, li.name, li.qty, li.unit,
             case when s.includes_expenses then li.unit_price end, case when s.includes_expenses then li.total else 0 end,
             li.brand, li.origin, li.condition, li.part_number, li.warranty_months
      from public.line_items li where li.job_id = j.id;
    end loop;

    -- Keep the history honest: the same correction trail as the original.
    insert into public.visit_corrections (visit_id, reason, before, after, corrected_at, corrected_by)
    select new_visit, c.reason, public.share_snapshot(c.before, s.includes_expenses), public.share_snapshot(c.after, s.includes_expenses),
           c.corrected_at, me
    from public.visit_corrections c where c.visit_id = r.id;

    if s.includes_expenses then perform public.write_visit_expense(new_visit); end if;
  end loop;
  perform set_config('bestim.replaying', '', true);

  insert into public.tracked_items (vehicle_id, job_type_id, catalog_item_id, interval_km, interval_months, last_done_km, last_done_date)
  select new_vehicle, t.job_type_id, t.catalog_item_id, t.interval_km, t.interval_months, t.last_done_km, t.last_done_date
  from public.tracked_items t where t.vehicle_id = src.id;
  perform public.recompute_tracked(new_vehicle);

  if s.includes_expenses then
    insert into public.expenses (vehicle_id, user_id, category, amount, currency, description, expense_date)
    select new_vehicle, me, e.category, e.amount, e.currency, e.description, e.expense_date
    from public.expenses e where e.vehicle_id = src.id and not e.from_log and e.visit_id is null;
  end if;

  update public.vehicles set current_odometer = src.current_odometer where id = new_vehicle;
  update public.vehicle_shares set status = 'accepted' where id = s.id;
  return new_vehicle;
end;
$$;
