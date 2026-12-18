-- R3-013: a car whose make was typed by hand showed no name in Recently deleted: concat_ws gives '' (not null) when the
-- car is not in the catalogue, so coalesce never reached the typed make and model. nullif fixes both languages.
create or replace function public.my_deleted_items()
returns table (kind text, id uuid, vehicle_id uuid, title text, deleted_at timestamptz, purge_at timestamptz,
               title_ar text, title_en text, item_date date, amount numeric)
language sql stable security definer set search_path = '' as $$
  select 'vehicle', v.id, v.id, concat_ws(' ', v.make, v.model, v.year), v.deleted_at, v.deleted_at + interval '30 days',
    concat_ws(' ', coalesce(nullif(trim(v.nickname), ''), nullif(concat_ws(' ', mk.name_ar, md.name_ar), ''), concat_ws(' ', v.make, v.model)), v.year),
    concat_ws(' ', coalesce(nullif(trim(v.nickname), ''), nullif(concat_ws(' ', mk.name_en, md.name_en), ''), concat_ws(' ', v.make, v.model)), v.year),
    null::date, null::numeric
  from public.vehicles v
  left join public.car_models md on md.id = v.car_model_id
  left join public.car_makes mk on mk.id = md.make_id
  where v.user_id = (select auth.uid()) and v.deleted_at is not null
  union all
  select 'visit', s.id, s.vehicle_id, coalesce(s.workshop_name, s.visit_date::text), s.deleted_at, s.deleted_at + interval '30 days',
    (select string_agg(coalesce(jt.name_ar, j.custom_name), '، ' order by j.sort) from public.jobs j left join public.job_types jt on jt.id = j.job_type_id where j.visit_id = s.id),
    (select string_agg(coalesce(jt.name_en, j.custom_name), ', ' order by j.sort) from public.jobs j left join public.job_types jt on jt.id = j.job_type_id where j.visit_id = s.id),
    s.visit_date,
    (select sum(li.total) from public.jobs j join public.line_items li on li.job_id = j.id where j.visit_id = s.id)
  from public.visits s where s.user_id = (select auth.uid()) and s.deleted_at is not null
  order by 5 desc;
$$;
revoke execute on function public.my_deleted_items() from public, anon;
grant execute on function public.my_deleted_items() to authenticated;

-- R3-017: help text that names buttons which do not exist. Delete page: the menu button on Home, and the word is typed.
update public.site_pages set
  body_ar = replace(replace(body_ar,
    '- 2. اضغط تبويب «حسابي» في الشريط السفلي.' || chr(10) || '- 3. انزل إلى أسفل الشاشة واضغط «حذف حسابي».',
    '- 2. من الصفحة الرئيسية اضغط زر القائمة ☰ (فوق).' || chr(10) || '- 3. اضغط «حذف حسابي».'),
    '- 4. ستظهر رسالة «حذف حسابك نهائيا؟». أكّد الحذف.',
    '- 4. اكتب كلمة «حذف» في الخانة ثم اضغط زر الحذف الأحمر. يمكنك استرجاع حسابك خلال 30 يوما بتسجيل الدخول.'),
  body_en = replace(replace(body_en,
    '- 2. Tap the Account tab in the bottom bar.' || chr(10) || '- 3. Scroll to the bottom of the screen and tap Delete my account.',
    '- 2. On Home, tap the menu button (top).' || chr(10) || '- 3. Tap Delete my account.'),
    '- 4. A message will ask Delete your account permanently? Confirm the deletion.',
    '- 4. Type the word delete in the box, then tap the red delete button. You can bring your account back within 30 days by signing in.')
where slug = 'delete-account';
-- Support page: the add button is the round + at the bottom, with no text.
update public.site_pages set
  body_en = replace(body_en, 'Tap Log in the middle of the bottom bar, then choose Voice or Manual.', 'Tap the round + button at the bottom, then choose Voice or Manual.'),
  body_ar = replace(body_ar, 'اضغط «سجّل» اللي في نص الشريط تحت، واختار «صوت» أو «يدوي».', 'اضغط زرار + المدوّر اللي تحت، واختار «صوت» أو «يدوي».')
where slug = 'support';
