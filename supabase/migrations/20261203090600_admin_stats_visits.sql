-- Record book v2 (docs/RECORD-BOOK-V2-DESIGN.md 3.8), migration 7: the admin dashboard counts the one record book.
-- Records = live visits (every log has a visit copy since 20261203090300, so this is complete and nothing counts twice).
-- By voice = source 'voice'; by hand = 'manual' + 'widget'. Corrections = visit_corrections.
-- The JSON keys and row shapes are unchanged (logs, logs_7d, logs_voice, logs_manual, recent_logs rows
-- {title, service_date, cost, currency, source, status}), so bestim-landing needs no change.
-- (20261203090500 is the share migration; it ships later with BUG-020.)

-- A visit as the dashboard's old "log" row: first job's name, visit date, total (null when 0, like a log without a cost),
-- the owner's currency, source, and the trust status the app shows.
create function public.admin_visit_rows(p_user uuid, p_limit integer, p_offset integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select coalesce((select coalesce(jt.name_ar, j.custom_name) from public.jobs j left join public.job_types jt on jt.id = j.job_type_id
                     where j.visit_id = v.id order by j.sort limit 1), v.workshop_name, '') as title,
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
revoke execute on function public.admin_visit_rows(uuid, integer, integer) from public, anon, authenticated;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'users_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'users_30d', (select count(*) from public.profiles where created_at > now() - interval '30 days'),
    'vehicles', (select count(*) from public.vehicles),
    'logs', (select count(*) from public.visits where deleted_at is null),
    'logs_7d', (select count(*) from public.visits where deleted_at is null and created_at > now() - interval '7 days'),
    'logs_voice', (select count(*) from public.visits where deleted_at is null and source = 'voice'),
    'logs_manual', (select count(*) from public.visits where deleted_at is null and source <> 'voice'),
    'voice_7d', (select count(*) from public.ai_usage_log where kind = 'voice' and created_at > now() - interval '7 days'),
    'scan_7d', (select count(*) from public.ai_usage_log where kind = 'scan' and created_at > now() - interval '7 days'),
    'ai_failed_7d', (select count(*) from public.ai_usage_log where not ok and created_at > now() - interval '7 days'),
    'leads', (select count(*) from public.connect_leads),
    'leads_7d', (select count(*) from public.connect_leads where created_at > now() - interval '7 days')
  ) into r;
  return r;
end $$;

create or replace function public.admin_user_list(p_search text, p_limit integer, p_offset integer)
returns table (id uuid, email text, full_name text, created_at timestamptz, last_sign_in_at timestamptz, vehicles bigint, logs bigint,
               plan_id text, suspended boolean, admin_role text, total bigint)
language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(trim(coalesce(p_search, '')));
begin
  perform public.require_pii_admin();
  return query
  with found as (
    select p.id, u.email::text as email, p.full_name, p.created_at, u.last_sign_in_at, (u.banned_until is not null and u.banned_until > now()) as suspended
    from public.profiles p join auth.users u on u.id = p.id
    -- position() instead of ilike so a "%" or "_" in the search box is just a character
    where q = '' or position(q in lower(coalesce(u.email, ''))) > 0 or position(q in lower(p.full_name)) > 0
  ),
  counted as (select count(*) as n from (select 1 from found limit 10001) c),
  pg as (select * from found f order by f.created_at desc, f.id limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0))
  select pg.id, pg.email, pg.full_name, pg.created_at, pg.last_sign_in_at,
         v.n, l.n,
         coalesce(up.plan_id, (select pl.id from public.plans pl where pl.is_default limit 1)),
         pg.suspended, a.role, (select c.n from counted c)
  from pg
  left join lateral (select count(*) as n from public.vehicles x where x.user_id = pg.id) v on true
  left join lateral (select count(*) as n from public.visits x where x.user_id = pg.id and x.deleted_at is null) l on true
  left join public.user_plans up on up.user_id = pg.id and (up.expires_at is null or up.expires_at > now())
  left join public.admins a on a.user_id = pg.id
  order by pg.created_at desc, pg.id;
end $$;

create or replace function public.admin_user_detail(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.require_pii_admin();
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), 'view_user', p_user::text,
          jsonb_build_object('admin_email', (select email from auth.users where id = auth.uid())));
  select jsonb_build_object(
    'id', p.id,
    'email', u.email,
    'full_name', p.full_name,
    'language', p.language,
    'created_at', p.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'provider', u.raw_app_meta_data ->> 'provider',
    'onboarding_completed', p.onboarding_completed,
    'logs_voice', (select count(*) from public.visits where user_id = p.id and deleted_at is null and source = 'voice'),
    'logs_manual', (select count(*) from public.visits where user_id = p.id and deleted_at is null and source <> 'voice'),
    'corrections', (select count(*) from public.visit_corrections where corrected_by = p.id),
    'vehicles', coalesce((select jsonb_agg(jsonb_build_object('make', v.make, 'model', v.model, 'year', v.year,
        'odometer', v.current_odometer, 'unit', v.odometer_unit, 'primary', v.is_primary) order by v.created_at)
        from public.vehicles v where v.user_id = p.id), '[]'),
    'recent_logs', public.admin_visit_rows(p.id, 10, 0),
    'ai_days', coalesce((select jsonb_agg(x) from (
        select day, count, scans from public.voice_usage where user_id = p.id order by day desc limit 14) x), '[]'),
    'plan_id', (select plan_id from public.user_plans where user_id = p.id),
    'plan_source', (select source from public.user_plans where user_id = p.id),
    'plan_expires_at', (select expires_at from public.user_plans where user_id = p.id)
  ) into r
  from public.profiles p join auth.users u on u.id = p.id
  where p.id = p_user;
  return r;
end $$;

create or replace function public.admin_user_logs(p_user uuid, p_limit integer default 25, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_pii_admin();
  return jsonb_build_object(
    'total', (select count(*) from public.visits where user_id = p_user and deleted_at is null),
    'rows', public.admin_visit_rows(p_user, p_limit, p_offset));
end $$;
