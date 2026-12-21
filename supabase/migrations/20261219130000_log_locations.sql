-- Round 1.3 phase 8: where a record was saved. Optional (the person switches it on in Account), one rounded point per record.
-- Rounded to 3 decimals (about 100 m) before it leaves the phone. Kept 12 months; deleted with the account.
create table public.log_locations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('visit', 'expense')),
  record_id uuid not null,
  lat numeric(7, 3) not null check (lat between -90 and 90),
  lng numeric(7, 3) not null check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  unique (kind, record_id)
);
create index log_locations_user on public.log_locations (user_id, created_at);
alter table public.log_locations enable row level security;
create policy "own locations" on public.log_locations for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, delete on public.log_locations to authenticated;

-- Dashboard: areas, never people. A 0.1 degree grid (about 10 km), last 12 months, only cells with 3+ records so nobody can be picked out.
create function public.admin_location_areas() returns table (lat numeric, lng numeric, records bigint, people bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select round(l.lat, 1), round(l.lng, 1), count(*), count(distinct l.user_id)
    from public.log_locations l where l.created_at > now() - interval '12 months'
    group by 1, 2 having count(*) >= 3 order by 3 desc limit 100;
end $$;
revoke execute on function public.admin_location_areas() from public, anon;
grant execute on function public.admin_location_areas() to authenticated;
