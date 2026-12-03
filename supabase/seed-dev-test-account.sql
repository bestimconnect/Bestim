-- DEV DATABASE ONLY (bestim-dev, btfjrrimrqksylznkglc). Never run on production.
-- Test account for simulator testing: shady@test.com. The password is not stored here: __PW__ is replaced at run time.
-- Re-runnable: deletes the old test user first (cascades to their data).
-- Run: sed "s/__PW__/<password>/" this file > /tmp/x.sql && supabase db query --linked -f /tmp/x.sql

begin;
delete from auth.users where email = 'shady@test.com';

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  'shady@test.com', crypt('__PW__', gen_salt('bf')), now() - interval '400 days',
  '{"provider":"email","providers":["email"]}', '{"full_name":"شادي"}', now() - interval '400 days', now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
values (gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'email',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","email":"shady@test.com","email_verified":true}', now(), now(), now());

update public.profiles set full_name = 'شادي', language = 'ar', currency = 'EGP', onboarding_completed = true
where id = 'aaaaaaaa-0000-4000-8000-000000000001';

-- Everything below runs as the user, so RLS, guards and triggers behave exactly as in the app.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

insert into public.vehicles (id, make, model, year, plate_number, color, current_odometer, is_primary, nickname, vehicle_type, fuel_type, daily_km_hint)
values ('bbbbbbbb-0000-4000-8000-000000000001', 'Toyota', 'Corolla', 2019, 'ق ط ر ١٢٣٤', 'أبيض', 62000, true, 'الكورولا', 'sedan', 'petrol', 60),
       ('bbbbbbbb-0000-4000-8000-000000000002', 'Hyundai', 'Elantra', 2016, 'م ن ص ٥٦٧٨', 'فضي', 118000, false, null, 'sedan', 'petrol', 40);

-- Old-style records (what voice / quick add write today), oldest first so readings only go up.
insert into public.maintenance_logs (vehicle_id, service_type_id, title, odometer_reading, cost, currency, service_date, location, source, status, interval_km, interval_months)
values
 ('bbbbbbbb-0000-4000-8000-000000000001', '2af63df0-6ee7-4caf-9540-c22ae28300c6', 'تغيير الزيت', 63500, 1450, 'EGP', current_date - 330, 'مركز تويوتا - مدينة نصر', 'manual', 'verified', 5000, 6),
 ('bbbbbbbb-0000-4000-8000-000000000001', 'b212f717-69db-4c05-b04c-815b5d2b4efb', 'ضبط زوايا وترصيص', 64200, 350, 'EGP', current_date - 300, 'الحاج محمود للكاوتش', 'manual', 'verified', 10000, 6),
 ('bbbbbbbb-0000-4000-8000-000000000001', '2af63df0-6ee7-4caf-9540-c22ae28300c6', 'تغيير الزيت', 69100, 1600, 'EGP', current_date - 190, 'مركز تويوتا - مدينة نصر', 'voice', 'verified', 5000, 6),
 ('bbbbbbbb-0000-4000-8000-000000000001', '5f653bf0-4c7f-4cd2-a095-7761612b2590', 'تغيير مساحات الزجاج', 70300, 450, 'EGP', current_date - 160, null, 'voice', 'verified', 20000, 12),
 ('bbbbbbbb-0000-4000-8000-000000000002', 'f2581851-40e2-49ec-8edd-e74417f866d3', 'فحص دوري شامل', 121500, 900, 'EGP', current_date - 120, 'ورشة أبو علي', 'manual', 'verified', 20000, 12),
 ('bbbbbbbb-0000-4000-8000-000000000002', '2af63df0-6ee7-4caf-9540-c22ae28300c6', 'تغيير الزيت', 124800, 1300, 'EGP', current_date - 40, 'ورشة أبو علي', 'voice', 'verified', 5000, 6);

-- New-style visits (manual form), through the same function the app calls.
select public.save_visit(jsonb_build_object(
  'vehicle_id', 'bbbbbbbb-0000-4000-8000-000000000001', 'visit_date', (current_date - 75)::text, 'odometer', 74200,
  'workshop_name', 'مركز تويوتا - مدينة نصر', 'workshop_phone', '01001234567', 'notes', 'صيانة ٧٥ ألف',
  'jobs', jsonb_build_array(
    jsonb_build_object('specialist_key', 'mechanic', 'job_type_id', '92337f3d-989d-4037-2af4-985578ee7aab', 'items', jsonb_build_array(
      jsonb_build_object('type', 'part', 'name', 'زيت موتور ٥W-30 - ٤ لتر', 'qty', 1, 'total', 1200),
      jsonb_build_object('type', 'part', 'name', 'فلتر زيت', 'qty', 1, 'total', 250),
      jsonb_build_object('type', 'labor', 'name', 'مصنعية', 'total', 150))),
    jsonb_build_object('specialist_key', 'mechanic', 'job_type_id', '38cea9b3-cb17-42bb-d285-c909cf7d47b9', 'items', jsonb_build_array(
      jsonb_build_object('type', 'part', 'name', 'فلتر هوا', 'qty', 1, 'total', 320),
      jsonb_build_object('type', 'labor', 'name', 'مصنعية', 'total', 0))),
    jsonb_build_object('specialist_key', 'mechanic', 'job_type_id', '873fbf55-dfbe-2829-bab7-356bb9cbce7c', 'items', jsonb_build_array(
      jsonb_build_object('type', 'part', 'name', 'فلتر تكييف', 'qty', 1, 'total', 280),
      jsonb_build_object('type', 'labor', 'name', 'مصنعية', 'total', 0)))
  )));

select public.save_visit(jsonb_build_object(
  'vehicle_id', 'bbbbbbbb-0000-4000-8000-000000000001', 'visit_date', (current_date - 20)::text, 'odometer', 77900,
  'workshop_name', 'فرامل الشروق', 'notes', '',
  'jobs', jsonb_build_array(
    jsonb_build_object('specialist_key', 'brakes_booster_specialist', 'job_type_id', '9884cfe4-b610-a84a-52fb-9a8394780bb0', 'items', jsonb_build_array(
      jsonb_build_object('type', 'part', 'name', 'تيل فرامل أمامي', 'qty', 1, 'total', 950),
      jsonb_build_object('type', 'labor', 'name', 'مصنعية', 'total', 200))),
    jsonb_build_object('specialist_key', 'electrician', 'job_type_id', 'ce142891-05bc-bb5c-cf46-86d1cdcee309', 'items', jsonb_build_array(
      jsonb_build_object('type', 'part', 'name', 'بطارية ٧٠ أمبير', 'qty', 1, 'total', 3400),
      jsonb_build_object('type', 'labor', 'name', 'مصنعية', 'total', 0)))
  )));

-- Fuel fill-ups (Corolla), so the fuel and spending screens have numbers.
insert into public.expenses (vehicle_id, category, amount, currency, description, expense_date, liters, odometer_reading, full_tank)
select 'bbbbbbbb-0000-4000-8000-000000000001', 'fuel', l * 15.75, 'EGP', 'بنزين ٩٢', current_date - d, l, km, true
from (values (88, 74800, 38), (66, 75400, 36), (44, 76100, 40), (25, 76800, 37), (10, 77600, 39), (3, 78300, 35)) v(d, km, l);

reset role;
select (select count(*) from public.vehicles where user_id = 'aaaaaaaa-0000-4000-8000-000000000001') cars,
       (select count(*) from public.maintenance_logs where user_id = 'aaaaaaaa-0000-4000-8000-000000000001') logs,
       (select count(*) from public.visits where user_id = 'aaaaaaaa-0000-4000-8000-000000000001') visits,
       (select count(*) from public.expenses where user_id = 'aaaaaaaa-0000-4000-8000-000000000001') expenses;
commit;
