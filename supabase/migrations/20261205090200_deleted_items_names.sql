-- "Recently deleted" (UX #123, and the English car names): each row also carries its name in Arabic and English
-- (car: catalog make + model, or the nickname; visit: its job names), the visit date and the visit total.
-- Old builds keep reading `title`, which is unchanged. The return type changes, so the function is dropped and made again.
drop function if exists public.my_deleted_items();

create function public.my_deleted_items()
returns table (kind text, id uuid, vehicle_id uuid, title text, deleted_at timestamptz, purge_at timestamptz,
               title_ar text, title_en text, item_date date, amount numeric)
language sql stable security definer set search_path = '' as $$
  select 'vehicle', v.id, v.id, concat_ws(' ', v.make, v.model, v.year), v.deleted_at, v.deleted_at + interval '30 days',
    concat_ws(' ', coalesce(nullif(trim(v.nickname), ''), concat_ws(' ', mk.name_ar, md.name_ar), concat_ws(' ', v.make, v.model)), v.year),
    concat_ws(' ', coalesce(nullif(trim(v.nickname), ''), concat_ws(' ', mk.name_en, md.name_en), concat_ws(' ', v.make, v.model)), v.year),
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
