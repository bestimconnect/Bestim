-- NEW-18 / decisions Q153: app settings the server owns, readable by every app (signed in or not).
-- 'app_update' = the oldest app version still allowed. Older apps show a "please update" sheet; after
-- required_after (ISO date, null = never) the sheet can't be closed. 0.0.0 = nobody is asked yet.
create table if not exists public.app_config (
  key text primary key,
  value jsonb not null
);

alter table public.app_config enable row level security;

drop policy if exists "app_config readable by all" on public.app_config;
create policy "app_config readable by all" on public.app_config for select to anon, authenticated using (true);

grant select on public.app_config to anon, authenticated;

insert into public.app_config (key, value) values
  ('app_update', '{"min_version":"0.0.0","required_after":null,"ios_url":null,"android_url":"https://play.google.com/store/apps/details?id=com.bestim.app"}')
on conflict (key) do nothing;
