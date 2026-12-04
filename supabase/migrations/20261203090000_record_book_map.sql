-- Record book v2 (docs/RECORD-BOOK-V2-DESIGN.md 3.4), migration 1 of the move.
-- 1. Q156: the 8 v1 service types that had reminders but no tracked catalog job get one, with v1's intervals as defaults
--    (Ahmed may change them in the catalog). 4 new jobs, 4 existing jobs marked tracked.
-- 2. service_type_job_map: the permanent v1 service type -> v2 job type map (was a temp table inside backfill_v2_from_logs()).
--    Used by the logs -> visits copy (old builds), the widget's legacy branch, and the app to turn voice output
--    (a service_types.name_en) into a catalog job.

-- ─── 1. Catalog (Q156) ──────────────────────────────────────────────────────
-- New jobs: category "INSPECTION" label, the system's specialist. Ids follow the seed's md5(natural key)::uuid idea.
insert into public.job_types (id, specialist_key, category_en, category_ar, system_id, name_en, name_ar, tracked,
                              default_interval_km, default_interval_months, sort)
values
  (md5('job_type:Brake inspection')::uuid, 'brakes_booster_specialist', 'INSPECTION', 'الفحص', 10, 'Brake inspection', 'فحص الفرامل', true, 20000, 12, 226),
  (md5('job_type:Coolant check')::uuid, 'radiator_cooling_specialist', 'INSPECTION', 'الفحص', 4, 'Coolant check', 'فحص سائل التبريد', true, 30000, 12, 227),
  (md5('job_type:A/C service')::uuid, 'air_conditioning_specialist', 'INSPECTION', 'الفحص', 14, 'A/C service', 'فحص التكييف', true, 20000, 12, 228),
  (md5('job_type:Transmission check')::uuid, 'gearbox_clutch_specialist', 'INSPECTION', 'الفحص', 5, 'Transmission check', 'فحص ناقل الحركة', true, 60000, 24, 229)
on conflict (id) do nothing;

update public.job_types j set tracked = true, default_interval_km = x.km, default_interval_months = x.months
from (values ('Battery / charging test', 10000, 6), ('Wheel alignment', 10000, 6),
             ('General check-up', 20000, 12), ('Front discs replacement', 80000, null::integer)) x(name_en, km, months)
where j.name_en = x.name_en;

-- ─── 2. The map ─────────────────────────────────────────────────────────────
create table public.service_type_job_map (
  service_type_id uuid primary key references public.service_types(id) on delete cascade,
  job_type_id uuid not null references public.job_types(id) on delete cascade
);
create index service_type_job_map_job on public.service_type_job_map (job_type_id);
alter table public.service_type_job_map enable row level security;
create policy "service type map readable" on public.service_type_job_map for select to anon, authenticated using (true);
grant select on public.service_type_job_map to anon, authenticated;

-- Judgement calls (from the backfill): Transmission Oil Change -> automatic, Brake Pad Replacement -> front pads,
-- Oil Filter -> engine oil change (the filter is part of that job).
insert into public.service_type_job_map (service_type_id, job_type_id)
select st.id, jt.id
from (values
    ('Oil Change', 'Engine oil change'), ('Oil Filter', 'Engine oil change'),
    ('Spark Plug Replacement', 'Spark plugs replacement'), ('Timing Belt', 'Timing belt kit replacement'),
    ('Drive Belt', 'Drive / accessory belt replacement'), ('Air Filter', 'Air filter replacement'),
    ('Cabin Filter', 'Cabin (A/C) filter replacement'), ('Fuel Filter', 'Fuel filter replacement'),
    ('Brake Pad Replacement', 'Front brake pads replacement'), ('Brake Disc Replacement', 'Front discs replacement'),
    ('Brake Fluid Change', 'Brake fluid change & bleeding'), ('Tire Replacement', 'New tyres'),
    ('Tire Rotation', 'Tyre rotation'), ('Wheel Alignment & Balancing', 'Wheel alignment'),
    ('Battery Replacement', 'Battery replacement'), ('Battery Check', 'Battery / charging test'),
    ('Bulb Replacement', 'Bulb replacement'), ('Coolant Change', 'Coolant change / flush'),
    ('AC Gas Refill', 'Refrigerant recharge'), ('Transmission Oil Change', 'Automatic transmission fluid change'),
    ('Shock Absorbers', 'Front shock absorbers replacement'), ('Wiper Replacement', 'Wiper blades replacement'),
    ('Full Inspection', 'General check-up'), ('Car Wash', 'Exterior wash'),
    ('Reverse Camera', 'Reverse camera installation'), ('Floor Mats', 'Floor mats'), ('Car Cover', 'Car cover'),
    ('Roof Rack', 'Roof rack / tow hook'), ('Seat Covers', 'Seat covers / reupholstery'), ('Window Tint', 'Window tint'),
    ('Steering Wheel Cover', 'Steering wheel cover'), ('Parking Sensors', 'Parking sensors installation / repair'),
    -- Q156
    ('Brake Inspection', 'Brake inspection'), ('Coolant Check', 'Coolant check'),
    ('AC Service', 'A/C service'), ('Transmission Check', 'Transmission check')
  ) m(service_en, job_en)
join public.service_types st on st.name_en = m.service_en
join public.job_types jt on jt.name_en = m.job_en;

-- Every pair must resolve: a renamed service or job would silently drop records out of tracking.
do $$
begin
  if (select count(*) from public.service_type_job_map) <> 36 then
    raise exception 'service_type_job_map: expected 36 rows, got %', (select count(*) from public.service_type_job_map);
  end if;
end $$;
