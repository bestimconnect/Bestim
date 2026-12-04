-- Record book v2 (docs/RECORD-BOOK-V2-DESIGN.md 3.7), migration 4: every maintenance log has a visit, and keeps one.
-- Old store builds keep writing maintenance_logs until users update (Q153: 60 days). The trigger log_to_visit copies each
-- new or changed log into its visit (visits.legacy_log_id), so the new app, which reads only visits, sees everything.
--
-- Copy shape (same as the first backfill): 1 visit (date, reading, place, notes, photos, source, needs_review from the log),
-- 1 job (the mapped job type, else a custom job named after the log), 2 line items (labor 0, one 'part' holding the cost).
-- Money: the log's own from_log expense (log_expense trigger) is ADOPTED by the visit (visit_id set); write_visit_expense is
-- never called for a copy, and any other expense on that visit is removed, so each log has exactly one expense row.
-- AFTER triggers fire by name: log_expense runs before log_to_visit, so the copy always sees the fresh from_log row.
-- Tracked items: a mapped job with an interval (the log's own, else the service default) is tracked on the car with that
-- interval, as v1 showed it. Corrections: new log_corrections rows are mirrored (legacy_correction_id).
-- Deleting a log deletes its visit (legacy_log_id on delete cascade); tracked items are then recomputed.
-- Accepted (design 3.7): if a record is edited in the new app and later in an old build, the old build's edit wins.

create function public.copy_log_to_visit(l public.maintenance_logs) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  st public.service_types;
  jt public.job_types;
  part_name text;
begin
  select * into st from public.service_types where id = l.service_type_id;
  select j.* into jt from public.service_type_job_map m join public.job_types j on j.id = m.job_type_id
  where m.service_type_id = l.service_type_id;

  insert into public.visits (vehicle_id, user_id, visit_date, odometer, workshop_name, notes, photos, legacy_log_id, created_at,
                             source, needs_review)
  values (l.vehicle_id, l.user_id, l.service_date, l.odometer_reading, left(nullif(btrim(l.location), ''), 200),
          left(nullif(btrim(l.description), ''), 2000), l.photos[1:10], l.id, l.created_at,
          case when l.details ->> 'from_widget' = 'true' then 'widget' when l.source = 'voice' then 'voice' else 'manual' end,
          l.status = 'needs_review')
  on conflict (legacy_log_id) do update set
    visit_date = excluded.visit_date, odometer = excluded.odometer, workshop_name = excluded.workshop_name,
    notes = excluded.notes, photos = excluded.photos, source = excluded.source, needs_review = excluded.needs_review
  returning id into v_id;

  delete from public.jobs where visit_id = v_id;
  insert into public.jobs (visit_id, specialist_key, job_type_id, custom_name, notes, sort)
  values (v_id, coalesce(jt.specialist_key, 'other'), jt.id,
          case when jt.id is null then left(coalesce(nullif(btrim(l.title), ''), st.name_ar, 'سجل'), 200) end,
          case when jt.id is not null and l.title not in (coalesce(st.name_en, ''), coalesce(st.name_ar, '')) then left(l.title, 2000) end,
          1);
  part_name := left(coalesce(nullif((
      select string_agg(case jsonb_typeof(p) when 'string' then p #>> '{}' else p ->> 'name' end, ' + ')
      from jsonb_array_elements(case when jsonb_typeof(l.parts_replaced) = 'array' then l.parts_replaced else '[]' end) p), ''),
    nullif(btrim(l.title), ''), st.name_ar, 'قطع'), 200);
  insert into public.line_items (job_id, type, name, qty, unit_price, total)
  select j.id, t.type, t.name, 1, t.amount, t.amount
  from public.jobs j
  cross join (values ('labor', 'مصنعية', 0::numeric), ('part', part_name, coalesce(l.cost, 0))) t(type, name, amount)
  where j.visit_id = v_id;

  -- One expense per log: the log's own, linked to the visit.
  delete from public.expenses where visit_id = v_id and not (from_log and log_id = l.id);
  update public.expenses e
  set visit_id = v_id, breakdown = jsonb_build_object('labor', 0, 'parts', e.amount, 'consumables', 0, 'other', 0)
  where e.log_id = l.id and e.from_log and e.visit_id is distinct from v_id;

  insert into public.visit_corrections (visit_id, reason, before, after, corrected_at, corrected_by, legacy_correction_id)
  select v_id, coalesce(nullif(btrim(c.reason), ''), '-'), jsonb_build_object(c.field_name, c.old_value),
         jsonb_build_object(c.field_name, c.new_value), c.corrected_at,
         (select p.id from public.profiles p where p.id = c.corrected_by), c.id
  from public.log_corrections c where c.log_id = l.id
  on conflict (legacy_correction_id) do nothing;

  if jt.id is not null and coalesce(l.interval_km, st.default_interval_km, l.interval_months, st.default_interval_months) is not null then
    insert into public.tracked_items (vehicle_id, job_type_id, interval_km, interval_months)
    values (l.vehicle_id, jt.id, coalesce(l.interval_km, st.default_interval_km), coalesce(l.interval_months, st.default_interval_months))
    on conflict (vehicle_id, job_type_id) where job_type_id is not null do update
      set interval_km = coalesce(l.interval_km, public.tracked_items.interval_km),
          interval_months = coalesce(l.interval_months, public.tracked_items.interval_months);
  end if;
  perform public.recompute_tracked(l.vehicle_id);
  return v_id;
end $$;
revoke execute on function public.copy_log_to_visit(public.maintenance_logs) from public, anon, authenticated;

create function public.log_to_visit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform public.recompute_tracked(old.vehicle_id); -- the visit already went with the log (cascade)
    return null;
  end if;
  perform public.copy_log_to_visit(new);
  return null;
end $$;
revoke execute on function public.log_to_visit() from public, anon, authenticated;
create trigger log_to_visit after insert or update or delete on public.maintenance_logs
  for each row execute function public.log_to_visit();

-- ─── Backfill, now one copy per log (the temp map is gone: service_type_job_map is the one source) ─
create or replace function public.backfill_v2_from_logs() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  l public.maintenance_logs;
  n integer := 0;
begin
  for l in select * from public.maintenance_logs m
           where not exists (select 1 from public.visits v where v.legacy_log_id = m.id)
           order by m.created_at loop
    perform public.copy_log_to_visit(l);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.backfill_v2_from_logs() from public, anon, authenticated;
grant execute on function public.backfill_v2_from_logs() to service_role;

select public.backfill_v2_from_logs();

-- ─── Live snoozes move onto the tracked items (design 3.3) ───────────────────
update public.tracked_items t set snoozed_until = r.due_date
from public.reminders r
join public.service_type_job_map m on m.service_type_id = r.service_type_id
where r.status = 'dismissed' and r.due_date > (now() at time zone 'Africa/Cairo')::date
  and t.vehicle_id = r.vehicle_id and t.job_type_id = m.job_type_id;
