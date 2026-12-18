-- Round 1.3 phase 3 (Ahmed's items 1, 5, 9): the petrol grade of a car (80, 92 or 95), its gearbox, and the petrol prices the admin sets.
-- vehicles.fuel_type stays the ENGINE type (petrol, diesel, hybrid, ev: it hides parts that do not fit). fuel_grade is only about petrol.

alter table public.vehicles add column fuel_grade smallint check (fuel_grade in (80, 92, 95));
alter table public.vehicles add column transmission text check (transmission in ('manual', 'automatic'));

-- Cars that burn petrol get 92 unless told otherwise; diesel and electric cars have no grade. Covers old app builds too.
create or replace function public.vehicle_fuel_grade() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.fuel_type in ('diesel', 'ev') then new.fuel_grade := null;
  elsif new.fuel_grade is null and (tg_op = 'INSERT' or old.fuel_type is distinct from new.fuel_type) then new.fuel_grade := 92;
  end if;
  return new;
end $$;
create trigger vehicle_fuel_grade before insert or update of fuel_type, fuel_grade on public.vehicles
  for each row execute function public.vehicle_fuel_grade();
update public.vehicles set fuel_grade = 92 where fuel_type in ('petrol', 'hybrid') and fuel_grade is null;

-- Petrol prices: one row per change, so old prices stay known. Nothing is invented here: until the admin sets a price, the app leaves litres empty.
create table public.fuel_prices (
  id bigint generated always as identity primary key,
  grade smallint not null check (grade in (80, 92, 95)),
  price numeric(6, 2) not null check (price > 0 and price < 1000),
  starts_at timestamptz not null default now(),
  changed_by uuid references auth.users (id) on delete set null
);
create index fuel_prices_grade_idx on public.fuel_prices (grade, starts_at desc, id desc);
alter table public.fuel_prices enable row level security;
create policy "fuel prices read" on public.fuel_prices for select to anon, authenticated using (true);
grant select on public.fuel_prices to anon, authenticated;

-- The price in force now, one row per grade.
create view public.fuel_prices_now with (security_invoker = true) as
  select distinct on (grade) grade, price, starts_at from public.fuel_prices where starts_at <= now() order by grade, starts_at desc, id desc;
grant select on public.fuel_prices_now to anon, authenticated;

create or replace function public.admin_set_fuel_price(p_grade smallint, p_price numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare old_price numeric;
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_grade not in (80, 92, 95) or p_price is null or p_price <= 0 or p_price >= 1000 then raise exception 'bad_price' using errcode = '22023'; end if;
  select price into old_price from public.fuel_prices_now where grade = p_grade;
  insert into public.fuel_prices (grade, price, changed_by) values (p_grade, round(p_price, 2), auth.uid());
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), 'fuel_price_set', 'fuel:' || p_grade,
          jsonb_build_object('admin_email', (select email from auth.users where id = auth.uid()), 'before', old_price, 'after', round(p_price, 2)));
end $$;
revoke execute on function public.admin_set_fuel_price(smallint, numeric) from public, anon;
grant execute on function public.admin_set_fuel_price(smallint, numeric) to authenticated;
