-- DB-01: plan limits for voice and odometer scans count per calendar month (Cairo), not per day.
-- Usage rows stay one per day, so the hidden per-day safety caps in the Edge Functions keep working.

-- Ahmed's table: Basic 5 and Pro 50 voice records a month, Max no limit; scans have no plan limit.
update public.plans set entitlements = (entitlements - 'voice_per_day' - 'scans_per_day')
  || jsonb_build_object('voice_per_month',
       case id when 'pro' then to_jsonb(50) else coalesce(entitlements -> 'voice_per_day', 'null'::jsonb) end,
       'scans_per_month', 'null'::jsonb);

create function public.voice_usage_month() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(count), 0)::integer from public.voice_usage
  where user_id = auth.uid() and day >= date_trunc('month', now() at time zone 'Africa/Cairo')::date;
$$;
create function public.scan_usage_month() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(scans), 0)::integer from public.voice_usage
  where user_id = auth.uid() and day >= date_trunc('month', now() at time zone 'Africa/Cairo')::date;
$$;
revoke execute on function public.voice_usage_month(), public.scan_usage_month() from public, anon;
grant execute on function public.voice_usage_month(), public.scan_usage_month() to authenticated;
