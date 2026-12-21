-- BUG-007 (QA 2026-12-05): "تغيير زيت وفلتر" (Oil & filter change) was its own untracked job type, so logging it gave no
-- oil reminder and no oil tile. It is the same service as "Engine oil change" (tracked, 5,000 km / 6 months, the Home oil
-- tile): it becomes a search name of that job, and its records count as engine oil changes (decisions Q186).
-- The job_types trigger bumps catalog_meta.version, so phones refetch the catalog.
do $$
declare
  dup constant uuid := '5d42e755-1109-593b-79a8-7b83e63888f4'; -- Oil & filter change
  oil constant uuid := '92337f3d-989d-4037-2af4-985578ee7aab'; -- Engine oil change
begin
  update public.job_types set aliases = aliases || array['تغيير زيت وفلتر', 'زيت وفلتر', 'Oil & filter change']
   where id = oil and not ('Oil & filter change' = any(aliases));

  -- Its past records become engine oil changes; a car already tracking engine oil keeps that item.
  update public.jobs set job_type_id = oil where job_type_id = dup;
  delete from public.tracked_items t where t.job_type_id = dup
     and exists (select 1 from public.tracked_items o where o.vehicle_id = t.vehicle_id and o.job_type_id = oil);
  update public.tracked_items set job_type_id = oil where job_type_id = dup;
  -- Cars that logged it start tracking engine oil (locked cars are read-only; they start with their next oil change).
  insert into public.tracked_items (vehicle_id, job_type_id)
  select distinct v.vehicle_id, oil
  from public.jobs j join public.visits v on v.id = j.visit_id join public.vehicles c on c.id = v.vehicle_id
  where j.job_type_id = oil and v.deleted_at is null and c.locked_at is null
  on conflict (vehicle_id, job_type_id) where job_type_id is not null do nothing;
  perform public.recompute_tracked(c.id) from public.vehicles c
   where c.locked_at is null and exists (select 1 from public.tracked_items t where t.vehicle_id = c.id and t.job_type_id = oil);

  delete from public.job_types where id = dup;
end $$;

-- A phone still holding the old catalog (or a recent search) can still send the old id: it is saved as engine oil.
create function public.oil_filter_is_engine_oil() returns trigger language plpgsql set search_path = '' as $$
begin
  new.job_type_id := '92337f3d-989d-4037-2af4-985578ee7aab';
  return new;
end $$;
revoke execute on function public.oil_filter_is_engine_oil() from public, anon, authenticated;
create trigger oil_filter_is_engine_oil before insert or update of job_type_id on public.jobs
  for each row when (new.job_type_id = '5d42e755-1109-593b-79a8-7b83e63888f4')
  execute function public.oil_filter_is_engine_oil();
