-- Admin dashboard catches up with the app:
-- * deleted cars no longer count as cars (overview, user list, user page);
-- * the user page shows locked cars and a pending account deletion;
-- * the "please update" message (app_config.app_update) can be set from the dashboard, owner and admin only.

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'users_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'users_30d', (select count(*) from public.profiles where created_at > now() - interval '30 days'),
    'vehicles', (select count(*) from public.vehicles where deleted_at is null),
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
  left join lateral (select count(*) as n from public.vehicles x where x.user_id = pg.id and x.deleted_at is null) v on true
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
        'odometer', v.current_odometer, 'unit', v.odometer_unit, 'primary', v.is_primary,
        'locked', (to_jsonb(v) ->> 'locked_at') is not null) /* works before car_lock is applied */ order by v.created_at)
        from public.vehicles v where v.user_id = p.id and v.deleted_at is null), '[]'),
    'deletion_requested_at', p.deleted_at,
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

create or replace function public.set_app_update(min_version text, required_after date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old_value jsonb;
  new_value jsonb;
begin
  if not coalesce(public.has_role(array['owner', 'admin']), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(min_version, '') !~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$' then
    raise exception 'version must look like 1.2.0' using errcode = '22023';
  end if;
  select value into old_value from public.app_config where key = 'app_update' for update;
  new_value := old_value || jsonb_build_object('min_version', min_version, 'required_after', required_after);
  update public.app_config set value = new_value where key = 'app_update';
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), 'app_update_change', 'app_config:app_update',
          jsonb_build_object('admin_email', (select email from auth.users where id = auth.uid()), 'before', old_value, 'after', new_value));
end $$;
revoke execute on function public.set_app_update(text, date) from public, anon;
grant execute on function public.set_app_update(text, date) to authenticated;
