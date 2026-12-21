-- L-24 / rule 5: each part reminds by km, by time, or both.

-- Per car: 0 = "not by this" (null still means "use the catalog default").
alter table public.tracked_items drop constraint tracked_items_interval_km_check,
  add constraint tracked_items_interval_km_check check (interval_km >= 0),
  drop constraint tracked_items_interval_months_check,
  add constraint tracked_items_interval_months_check check (interval_months >= 0);

create or replace function public.tracked_health(p_vehicle_id uuid)
returns table (tracked_item_id uuid, job_type_id uuid, catalog_item_id uuid, system_id smallint, weight smallint,
               interval_km integer, interval_months integer, last_done_km integer, last_done_date date,
               health numeric, state text, remaining_km integer, remaining_days integer, due_date date)
language sql stable security invoker set search_path = '' as $$
  select t.id, t.job_type_id, t.catalog_item_id, s.id, coalesce(s.health_weight, 1::smallint),
         i.km, i.months, t.last_done_km, t.last_done_date, h.health, h.state, h.remaining_km, h.remaining_days, h.due_date
  from public.tracked_items t
  join public.vehicles v on v.id = t.vehicle_id
  left join public.job_types jt on jt.id = t.job_type_id
  left join public.catalog_items ci on ci.id = t.catalog_item_id
  left join public.systems s on s.id = coalesce(jt.system_id, ci.system_id)
  cross join lateral (select nullif(coalesce(t.interval_km, jt.default_interval_km), 0) as km,
                             nullif(coalesce(t.interval_months, jt.default_interval_months), 0) as months) i
  cross join lateral public.item_health(v.current_odometer, t.last_done_km, t.last_done_date, i.km, i.months,
    (now() at time zone 'Africa/Cairo')::date) h
  where t.vehicle_id = p_vehicle_id;
$$;

-- Time limits for parts that age even when the car is parked.
update public.job_types set default_interval_months = 60 where name_en = 'Timing belt kit replacement';
update public.job_types set default_interval_months = 36, tracked = true where name_en = 'Traffic inspection (licence renewal)';
update public.job_types set default_interval_months = 48, tracked = true where name_en = 'Hoses replacement';

-- Dashboard: the default for everyone. Both empty = no reminder.
create function public.admin_set_job_interval(p_job uuid, p_km integer, p_months integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.admin_role(), '') not in ('owner', 'admin', 'content') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.job_types set default_interval_km = p_km, default_interval_months = p_months,
    tracked = (p_km is not null or p_months is not null) where id = p_job;
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), 'job.interval', p_job::text, jsonb_build_object('km', p_km, 'months', p_months));
end $$;
revoke execute on function public.admin_set_job_interval(uuid, integer, integer) from public, anon;
grant execute on function public.admin_set_job_interval(uuid, integer, integer) to authenticated;
