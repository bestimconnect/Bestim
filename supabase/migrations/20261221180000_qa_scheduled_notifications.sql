-- DB-02: scheduled notifications. The dashboard saves a schedule; every 5 minutes the database calls the dashboard,
-- which claims what is due and sends it with the same code as "Send now".

create table public.scheduled_notifications (
  id uuid primary key default gen_random_uuid(),
  title_ar text not null, body_ar text not null, title_en text, body_en text,
  action text not null default 'none' check (action in ('none', 'screen', 'link')),
  action_value text,
  audience text not null check (audience in ('all', 'selected')),
  user_ids uuid[] not null default '{}',
  repeat text not null check (repeat in ('once', 'daily', 'every_n', 'weekly', 'monthly')),
  every_n integer check (every_n between 1 and 365),
  week_days integer[] not null default '{}', -- 0 = Sunday
  month_day integer check (month_day between 1 and 31), -- past the end of a short month = its last day
  at_time time not null,
  start_date date not null,
  end_date date,
  max_count integer check (max_count > 0),
  sent_count integer not null default 0,
  status text not null default 'active' check (status in ('active', 'paused', 'finished')),
  next_run_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.scheduled_notifications enable row level security;
grant select on public.scheduled_notifications to authenticated;
grant all on public.scheduled_notifications to service_role; -- the dashboard server writes, after its own role check
create policy "Owner and admin read schedules" on public.scheduled_notifications
  for select to authenticated using (public.has_role(array['owner', 'admin']));

alter table public.announcements add column schedule_id uuid references public.scheduled_notifications(id) on delete set null;

-- The first send time after p_after, all dates and times being Cairo's. Null = nothing left.
create function public.schedule_next(s public.scheduled_notifications, p_after timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select min((d.day + s.at_time) at time zone 'Africa/Cairo')
  from (select f.first + n as day
        from (select greatest(s.start_date, (p_after at time zone 'Africa/Cairo')::date) as first) f,
             generate_series(0, 800) n) d
  where (d.day + s.at_time) at time zone 'Africa/Cairo' > p_after
    and (s.end_date is null or d.day <= s.end_date)
    and case s.repeat
          when 'once' then d.day = s.start_date
          when 'daily' then true
          when 'every_n' then (d.day - s.start_date) % s.every_n = 0
          when 'weekly' then extract(dow from d.day)::integer = any (s.week_days)
          when 'monthly' then extract(day from d.day) = least(s.month_day, extract(day from date_trunc('month', d.day::timestamp) + interval '1 month - 1 day'))
        end;
$$;

-- A new or changed rule, or a resume, sets the next send time.
create function public.schedule_set_next() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT'
     or (old.status <> 'active' and new.status = 'active')
     or (new.repeat, new.every_n, new.week_days, new.month_day, new.at_time, new.start_date, new.end_date, new.max_count)
        is distinct from (old.repeat, old.every_n, old.week_days, old.month_day, old.at_time, old.start_date, old.end_date, old.max_count) then
    new.next_run_at := case when new.max_count is null or new.sent_count < new.max_count then public.schedule_next(new, now()) end;
    if new.next_run_at is null then new.status := 'finished'; end if;
  end if;
  return new;
end $$;
create trigger schedule_set_next before insert or update on public.scheduled_notifications
  for each row execute function public.schedule_set_next();

-- Takes what is due and moves each to its next time in the same step, so nothing is sent twice. A late run sends once:
-- the next time is counted from now, not from the missed one.
-- ponytail: claimed before sending, so a crash mid-send loses that one send instead of repeating it.
create function public.claim_due_notifications() returns setof public.scheduled_notifications
language sql security definer set search_path = '' as $$
  with due as (
    select s.id,
           case when s.max_count is null or s.sent_count + 1 < s.max_count then public.schedule_next(s, now()) end as nxt
    from public.scheduled_notifications s
    where s.status = 'active' and s.next_run_at <= now()
    order by s.next_run_at limit 10
    for update skip locked
  )
  update public.scheduled_notifications s
  set sent_count = s.sent_count + 1, next_run_at = due.nxt, status = case when due.nxt is null then 'finished' else 'active' end
  from due where s.id = due.id
  returning s.*;
$$;
revoke execute on function public.claim_due_notifications() from public, anon, authenticated;
grant execute on function public.claim_due_notifications() to service_role;

-- The timer. It does nothing until both secrets exist in Vault (set per environment at release, never in git):
--   cron_notifications_url = https://<site>/api/cron/notifications ; cron_secret = same value as the site's CRON_SECRET.
create extension if not exists pg_net;
select cron.schedule('bestim-scheduled-notifications', '*/5 * * * *', $$
  select net.http_post(url := u.decrypted_secret, headers := jsonb_build_object('Authorization', 'Bearer ' || k.decrypted_secret),
                       timeout_milliseconds := 60000)
  from vault.decrypted_secrets u, vault.decrypted_secrets k
  where u.name = 'cron_notifications_url' and k.name = 'cron_secret'
$$);
grant insert on public.admin_audit_log to service_role; -- the timer writes its own audit rows
