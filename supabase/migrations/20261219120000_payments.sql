-- Round 1.3 phase 6: payments. Paymob (test now, live later) or a manual transfer approved by an admin.
-- Pro is switched on ONLY by grant_paid_plan(), which only the server (service role) and the admin approve function can reach.

-- The audit log accepts the new actions.
create or replace function public.admin_log(p_action text, p_target text, p_detail jsonb default '{}') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_action not in ('create_user', 'create_admin', 'change_email', 'suspend_user', 'unsuspend_user', 'delete_user', 'send_push', 'plans_saved',
    'payment_setting', 'payment_approved', 'payment_rejected', 'payment_refunded', 'coupon_saved', 'coupon_deleted') then
    raise exception 'bad_action' using errcode = '22023';
  end if;
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), p_action, left(p_target, 200), coalesce(p_detail, '{}'::jsonb));
end $$;

-- ─── Settings: one row per platform ─────────────────
create table public.payment_settings (
  platform text primary key check (platform in ('ios', 'android', 'web')),
  provider text not null default 'off' check (provider in ('off', 'paymob', 'manual')),
  mode text not null default 'test' check (mode in ('test', 'live')),
  methods text[] not null default '{card}' check (methods <@ array['card', 'wallet', 'instapay']),
  updated_at timestamptz not null default now()
);
insert into public.payment_settings (platform) values ('ios'), ('android'), ('web');
-- Instructions the user sees on the manual page (bank account, InstaPay address...).
create table public.payment_manual (
  id boolean primary key default true check (id),
  note_ar text not null default '' check (length(note_ar) <= 1000),
  note_en text not null default '' check (length(note_en) <= 1000)
);
insert into public.payment_manual default values;

create table public.coupons (
  code text primary key check (code ~ '^[A-Z0-9]{3,20}$'),
  percent smallint not null check (percent between 1 and 100),
  plan_id text references public.plans(id) on delete cascade, -- empty = every plan
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer check (max_uses > 0),
  used_count integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null, -- deleting an account keeps the money record (accounting), just without the person
  plan_id text not null references public.plans(id) on delete restrict,
  period text not null check (period in ('month', 'year')),
  list_amount numeric(10, 2) not null,
  amount numeric(10, 2) not null check (amount >= 1),
  sale boolean not null default false,
  coupon text,
  provider text not null check (provider in ('paymob', 'manual')),
  mode text not null check (mode in ('test', 'live')),
  platform text not null check (platform in ('ios', 'android', 'web')),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled', 'refunded', 'rejected')),
  reference text check (length(reference) <= 200),   -- manual: the transfer number the user typed
  paymob_txn_id text,
  paymob_order_id text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create unique index payments_paymob_txn on public.payments (paymob_txn_id) where paymob_txn_id is not null; -- the same Paymob message can never pay twice
create index payments_user on public.payments (user_id, created_at desc);

alter table public.payment_settings enable row level security;
alter table public.payment_manual enable row level security;
alter table public.coupons enable row level security;
alter table public.payments enable row level security;
-- Reads: admins see everything; a user sees their own payments. Writes: only the functions below.
create policy "admins read payment settings" on public.payment_settings for select to authenticated using (public.is_admin());
create policy "admins read manual note" on public.payment_manual for select to authenticated using (public.is_admin());
create policy "admins read coupons" on public.coupons for select to authenticated using (public.is_admin());
create policy "own or admin payments" on public.payments for select to authenticated using ((select auth.uid()) = user_id or public.is_admin());
grant select on public.payment_settings, public.payment_manual, public.coupons, public.payments to authenticated;

-- ─── What the app asks: "how do I pay on this phone?" (no secrets here) ───
create function public.payment_config(p_platform text) returns table (provider text, mode text, methods text[], note_ar text, note_en text)
language sql stable security definer set search_path = '' as $$
  select s.provider, s.mode, s.methods, m.note_ar, m.note_en
  from public.payment_settings s cross join public.payment_manual m where s.platform = p_platform;
$$;
revoke execute on function public.payment_config(text) from public;
grant execute on function public.payment_config(text) to anon, authenticated;

-- ─── The price: the server's answer, never the phone's ───
-- The sale price counts for the first payment only; a coupon takes its percent off whatever price is in force.
create function public.price_quote(p_user uuid, p_plan text, p_period text, p_coupon text default null)
returns table (list_amount numeric, amount numeric, sale boolean, coupon text, error text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_list numeric; v_now numeric; v_amount numeric; v_pct smallint; v_code text := upper(trim(coalesce(p_coupon, '')));
  v_first boolean := not exists (select 1 from public.payments where user_id = p_user and status in ('paid', 'refunded'));
  c public.coupons;
begin
  select case when p_period = 'year' then p.price_yearly else p.price_monthly end into v_list from public.plans p where p.id = p_plan and p.is_active;
  if v_list is null or v_list <= 0 or p_period not in ('month', 'year') then return query select null::numeric, null::numeric, false, null::text, 'not_for_sale'; return; end if;
  v_now := case when v_first then coalesce(public.plan_price(p_plan, p_period = 'year'), v_list) else v_list end;
  v_amount := v_now;
  if v_code <> '' then
    select * into c from public.coupons where code = v_code;
    if not found or not c.is_active or (c.starts_at is not null and now() < c.starts_at) or (c.ends_at is not null and now() >= c.ends_at)
       or (c.plan_id is not null and c.plan_id <> p_plan) or (c.max_uses is not null and c.used_count >= c.max_uses) then
      return query select v_list, v_now, v_now < v_list, null::text, 'bad_coupon'; return;
    end if;
    v_amount := round(v_now * (100 - c.percent) / 100, 2);
  end if;
  if v_amount < 1 then return query select v_list, v_amount, v_now < v_list, nullif(v_code, ''), 'too_low'; return; end if;
  return query select v_list, v_amount, v_now < v_list, nullif(v_code, ''), null::text;
end $$;
revoke execute on function public.price_quote(uuid, text, text, text) from public, anon, authenticated; -- the server calls it

-- What the payment page shows (same numbers the server will charge).
create function public.my_quote(p_plan text, p_period text, p_coupon text default null)
returns table (list_amount numeric, amount numeric, sale boolean, coupon text, error text)
language sql stable security definer set search_path = '' as $$
  select * from public.price_quote(auth.uid(), p_plan, p_period, p_coupon);
$$;
revoke execute on function public.my_quote(text, text, text) from public, anon;
grant execute on function public.my_quote(text, text, text) to authenticated;

-- ─── Turn Pro on (idempotent). Only the server and the admin approval reach this. ───
create function public.grant_paid_plan(p_payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payments; v_end timestamptz; up public.user_plans;
begin
  select * into p from public.payments where id = p_payment for update;
  if not found or p.status = 'paid' then return; end if;            -- already done: a repeat adds nothing
  if p.status not in ('pending', 'failed', 'cancelled') then return; end if; -- refunded / rejected stay as they are
  select * into up from public.user_plans where user_id = p.user_id;
  -- the same plan still running is extended; anything else starts now
  v_end := (case when up.plan_id = p.plan_id and up.expires_at > now() then up.expires_at else now() end)
           + case when p.period = 'year' then interval '1 year' else interval '1 month' end;
  insert into public.user_plans (user_id, plan_id, source, expires_at) values (p.user_id, p.plan_id, 'paymob', v_end)
  on conflict (user_id) do update set plan_id = excluded.plan_id, source = 'paymob', expires_at = excluded.expires_at, updated_at = now();
  update public.payments set status = 'paid', paid_at = now() where id = p.id;
  if p.coupon is not null then update public.coupons set used_count = used_count + 1 where code = p.coupon; end if;
end $$;
revoke execute on function public.grant_paid_plan(uuid) from public, anon, authenticated;

-- ─── Manual transfer: the user says "I paid, reference X"; an admin approves ───
create function public.submit_manual_payment(p_plan text, p_period text, p_reference text, p_coupon text, p_platform text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q record; s public.payment_settings; v_id uuid;
begin
  if auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from public.payment_settings where platform = p_platform;
  if not found or s.provider <> 'manual' then raise exception 'payments_off' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_reference, ''))) < 3 then raise exception 'reference_needed' using errcode = 'P0001'; end if;
  if (select count(*) from public.payments where user_id = auth.uid() and status = 'pending') >= 3 then raise exception 'too_many_pending' using errcode = 'P0001'; end if;
  select * into q from public.price_quote(auth.uid(), p_plan, p_period, p_coupon);
  if q.error is not null then raise exception '%', q.error using errcode = 'P0001'; end if;
  insert into public.payments (user_id, plan_id, period, list_amount, amount, sale, coupon, provider, mode, platform, reference)
  values (auth.uid(), p_plan, p_period, q.list_amount, q.amount, q.sale, q.coupon, 'manual', s.mode, p_platform, left(trim(p_reference), 200))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.submit_manual_payment(text, text, text, text, text) from public, anon;
grant execute on function public.submit_manual_payment(text, text, text, text, text) to authenticated;

-- ─── Admin: settings, approvals, refunds, coupons ───
create function public.admin_set_payment_setting(p_platform text, p_provider text, p_mode text, p_methods text[], p_live_ready boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare before jsonb;
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  -- Live money needs the live keys to exist on the server; the dashboard checks that and passes the answer.
  if p_provider = 'paymob' and p_mode = 'live' and not p_live_ready then raise exception 'live_not_ready' using errcode = 'P0001'; end if;
  select to_jsonb(s) into before from public.payment_settings s where platform = p_platform;
  update public.payment_settings set provider = p_provider, mode = p_mode, methods = p_methods, updated_at = now() where platform = p_platform;
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), 'payment_setting', p_platform, jsonb_build_object('before', before, 'after', jsonb_build_object('provider', p_provider, 'mode', p_mode, 'methods', p_methods)));
end $$;

create function public.admin_set_manual_note(p_ar text, p_en text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.payment_manual set note_ar = left(p_ar, 1000), note_en = left(p_en, 1000);
end $$;

create function public.admin_review_payment(p_payment uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if p_action = 'approve' then
    if p.provider <> 'manual' or p.status <> 'pending' then raise exception 'bad_state' using errcode = 'P0001'; end if;
    perform public.grant_paid_plan(p.id);
  elsif p_action = 'reject' then
    if p.provider <> 'manual' or p.status <> 'pending' then raise exception 'bad_state' using errcode = 'P0001'; end if;
    update public.payments set status = 'rejected' where id = p.id;
  elsif p_action = 'refund' then
    if p.status <> 'paid' then raise exception 'bad_state' using errcode = 'P0001'; end if;
    -- The money goes back in Paymob's own dashboard (or by hand for manual); here the record is marked and the plan ends now.
    update public.payments set status = 'refunded' where id = p.id;
    update public.user_plans set expires_at = now(), updated_at = now() where user_id = p.user_id and plan_id = p.plan_id;
  else raise exception 'bad_action' using errcode = '22023'; end if;
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), case p_action when 'approve' then 'payment_approved' when 'reject' then 'payment_rejected' else 'payment_refunded' end, p.id::text,
          jsonb_build_object('user', p.user_id, 'plan', p.plan_id, 'amount', p.amount, 'provider', p.provider));
end $$;

create function public.admin_save_coupon(p_code text, p_percent smallint, p_plan text, p_starts timestamptz, p_ends timestamptz, p_max integer, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.coupons (code, percent, plan_id, starts_at, ends_at, max_uses, is_active)
  values (upper(trim(p_code)), p_percent, nullif(p_plan, ''), p_starts, p_ends, p_max, p_active)
  on conflict (code) do update set percent = excluded.percent, plan_id = excluded.plan_id, starts_at = excluded.starts_at, ends_at = excluded.ends_at, max_uses = excluded.max_uses, is_active = excluded.is_active;
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), 'coupon_saved', upper(trim(p_code)), jsonb_build_object('percent', p_percent, 'plan', p_plan, 'active', p_active));
end $$;

create function public.admin_delete_coupon(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.coupons where code = p_code;
  insert into public.admin_audit_log (admin_id, action, target, detail) values (auth.uid(), 'coupon_deleted', p_code, '{}');
end $$;

revoke execute on function public.admin_set_payment_setting(text, text, text, text[], boolean), public.admin_set_manual_note(text, text),
  public.admin_review_payment(uuid, text), public.admin_save_coupon(text, smallint, text, timestamptz, timestamptz, integer, boolean),
  public.admin_delete_coupon(text) from public, anon;
grant execute on function public.admin_set_payment_setting(text, text, text, text[], boolean), public.admin_set_manual_note(text, text),
  public.admin_review_payment(uuid, text), public.admin_save_coupon(text, smallint, text, timestamptz, timestamptz, integer, boolean),
  public.admin_delete_coupon(text) to authenticated;
