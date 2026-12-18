-- QA round 3, dashboard small items.

-- "Count" of a message sent to everyone is the number of accounts that existed when it was sent, not today's.
create or replace function public.admin_announcements(p_limit integer default 50)
returns table (id uuid, title_ar text, title_en text, audience text, push_sent integer, push_failed integer, recipients bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select a.id, a.title_ar, a.title_en, a.audience, a.push_sent, a.push_failed,
           case when a.audience = 'all' then (select count(*) from public.profiles p where p.created_at <= a.created_at)
                else (select count(*) from public.announcement_users u where u.announcement_id = a.id) end,
           a.created_at
    from public.announcements a order by a.created_at desc limit least(greatest(p_limit, 1), 200);
end $$;

-- A user's records carry the English job name too, so the English dashboard does not show Arabic ones. Typed names stay as typed.
create or replace function public.admin_visit_rows(p_user uuid, p_limit integer, p_offset integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select coalesce((select coalesce(jt.name_ar, j.custom_name) from public.jobs j left join public.job_types jt on jt.id = j.job_type_id
                     where j.visit_id = v.id order by j.sort limit 1), v.workshop_name, '') as title,
           coalesce((select coalesce(jt.name_en, j.custom_name) from public.jobs j left join public.job_types jt on jt.id = j.job_type_id
                     where j.visit_id = v.id order by j.sort limit 1), v.workshop_name, '') as title_en,
           v.visit_date as service_date,
           nullif((select sum(li.total) from public.jobs j join public.line_items li on li.job_id = j.id where j.visit_id = v.id), 0) as cost,
           coalesce((select p.currency from public.profiles p where p.id = v.user_id), 'EGP') as currency,
           case when v.source = 'voice' then 'voice' else 'manual' end as source,
           case when v.needs_review then 'needs_review'
                when exists (select 1 from public.visit_corrections c where c.visit_id = v.id) then 'corrected'
                else 'verified' end as status
    from public.visits v
    where v.user_id = p_user and v.deleted_at is null
    order by v.created_at desc, v.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) x;
$$;
