-- Round 1.3 phase 5 (Ahmed's item 7): the admin puts a plan on sale. The percent is never typed: it is worked out from the two prices.
alter table public.plans
  add column sale_price_monthly numeric(10, 2),
  add column sale_price_yearly numeric(10, 2),
  add column sale_starts_at timestamptz,
  add column sale_ends_at timestamptz,
  add column sale_name_ar text not null default '' check (length(sale_name_ar) <= 60),
  add column sale_name_en text not null default '' check (length(sale_name_en) <= 60);

-- A sale price is above 0 and below the normal price; the end is after the start; a sale has both dates.
alter table public.plans add constraint plans_sale_rules check (
  (sale_price_monthly is null or (sale_price_monthly > 0 and sale_price_monthly < price_monthly))
  and (sale_price_yearly is null or (sale_price_yearly > 0 and sale_price_yearly < price_yearly))
  and (sale_ends_at is null or (sale_starts_at is not null and sale_ends_at > sale_starts_at))
  and (sale_starts_at is null or sale_ends_at is not null)
  and ((sale_price_monthly is null and sale_price_yearly is null) or sale_ends_at is not null)
);

-- The price in force now (the server's clock decides, never the phone's). A free plan never has a sale: its price is not above 0.
create or replace function public.plan_price(p_plan text, p_yearly boolean default false) returns numeric
language sql stable security definer set search_path = '' as $$
  select case
    when p.sale_starts_at <= now() and now() < p.sale_ends_at and (case when p_yearly then p.sale_price_yearly else p.sale_price_monthly end) is not null
      then (case when p_yearly then p.sale_price_yearly else p.sale_price_monthly end)
    else (case when p_yearly then p.price_yearly else p.price_monthly end)
  end
  from public.plans p where p.id = p_plan and p.is_active;
$$;
revoke execute on function public.plan_price(text, boolean) from public, anon, authenticated; -- payments (service role) only

-- What the app shows: only plans whose sale is on right now.
create or replace function public.active_sales() returns table (plan_id text, sale_price_monthly numeric, sale_price_yearly numeric, sale_ends_at timestamptz, sale_name_ar text, sale_name_en text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.sale_price_monthly, p.sale_price_yearly, p.sale_ends_at, p.sale_name_ar, p.sale_name_en
  from public.plans p
  where p.is_active and p.sale_starts_at <= now() and now() < p.sale_ends_at and (p.sale_price_monthly is not null or p.sale_price_yearly is not null);
$$;
revoke execute on function public.active_sales() from public;
grant execute on function public.active_sales() to anon, authenticated;
