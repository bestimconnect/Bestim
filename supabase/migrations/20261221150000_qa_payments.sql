-- QA logic L-09 to L-12: payments.

create or replace function public.price_quote(p_user uuid, p_plan text, p_period text, p_coupon text default null)
returns table (list_amount numeric, amount numeric, sale boolean, coupon text, error text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_list numeric; v_now numeric; v_amount numeric; v_pct smallint; v_code text := upper(trim(coalesce(p_coupon, '')));
  v_first boolean := not exists (select 1 from public.payments y where y.user_id = p_user and (y.status in ('paid', 'refunded')
    or (y.status = 'pending' and y.sale and y.created_at > now() - interval '30 minutes')));
  c public.coupons;
begin
  select case when p_period = 'year' then p.price_yearly else p.price_monthly end into v_list from public.plans p where p.id = p_plan and p.is_active;
  if v_list is null or v_list <= 0 or p_period not in ('month', 'year') then return query select null::numeric, null::numeric, false, null::text, 'not_for_sale'; return; end if;
  v_now := case when v_first then coalesce(public.plan_price(p_plan, p_period = 'year'), v_list) else v_list end;
  v_amount := v_now;
  if v_code <> '' then
    select * into c from public.coupons where code = v_code;
    if not found or not c.is_active or (c.starts_at is not null and now() < c.starts_at) or (c.ends_at is not null and now() >= c.ends_at)
       or (c.plan_id is not null and c.plan_id <> p_plan) or (c.max_uses is not null and c.used_count + (select count(*) from public.payments x
          where x.coupon = c.code and x.status = 'pending' and x.user_id is distinct from p_user and x.created_at > now() - interval '30 minutes') >= c.max_uses) then
      return query select v_list, v_now, v_now < v_list, null::text, 'bad_coupon'; return;
    end if;
    v_amount := round(v_now * (100 - c.percent) / 100, 2);
  end if;
  if v_amount < 1 then return query select v_list, v_amount, v_now < v_list, nullif(v_code, ''), 'too_low'; return; end if;
  return query select v_list, v_amount, v_now < v_list, nullif(v_code, ''), null::text;
end $$;

create or replace function public.grant_paid_plan(p_payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payments; v_end timestamptz; up public.user_plans;
begin
  select * into p from public.payments where id = p_payment for update;
  if not found or p.status = 'paid' then return; end if;            -- already done: a repeat adds nothing
  if p.status not in ('pending', 'failed', 'cancelled') then return; end if; -- refunded / rejected stay as they are
  select * into up from public.user_plans where user_id = p.user_id;
  -- the same plan still running is extended; anything else starts now
  -- L-09: a plan given with no end date keeps none.
  v_end := case when up.plan_id = p.plan_id and up.expires_at is null then null
           else (case when up.plan_id = p.plan_id and up.expires_at > now() then up.expires_at else now() end)
                + case when p.period = 'year' then interval '1 year' else interval '1 month' end end;
  insert into public.user_plans (user_id, plan_id, source, expires_at) values (p.user_id, p.plan_id, 'paymob', v_end)
  on conflict (user_id) do update set plan_id = excluded.plan_id, source = 'paymob', expires_at = excluded.expires_at, updated_at = now();
  update public.payments set status = 'paid', paid_at = now() where id = p.id;
  if p.coupon is not null then update public.coupons set used_count = used_count + 1 where code = p.coupon; end if;
end $$;

-- L-11: a refund takes back the period that payment added, not the whole plan.
create or replace function public.end_refunded_plan(p_payment uuid) returns void
language sql security definer set search_path = '' as $$
  update public.user_plans u set updated_at = now(),
    expires_at = greatest(now(), u.expires_at - case when p.period = 'year' then interval '1 year' else interval '1 month' end)
  from public.payments p where p.id = p_payment and p.status = 'refunded' and u.user_id = p.user_id and u.plan_id = p.plan_id and u.expires_at is not null;
$$;

-- L-12: closing the payment page ends that attempt. A confirmation that still arrives turns the plan on (grant accepts 'cancelled').
create function public.cancel_my_payment(p_payment uuid) returns void
language sql security definer set search_path = '' as $$
  update public.payments set status = 'cancelled'
  where id = p_payment and user_id = (select auth.uid()) and provider = 'paymob' and status = 'pending';
$$;
revoke execute on function public.cancel_my_payment(uuid) from public, anon;
grant execute on function public.cancel_my_payment(uuid) to authenticated;
-- Attempts never finished (the app was closed) end after a day.
select cron.schedule('bestim-payments-expire', '47 3 * * *', $$update public.payments set status = 'cancelled' where provider = 'paymob' and status = 'pending' and created_at < now() - interval '1 day'$$);

-- The dashboard's refund takes the same way back.
create or replace function public.admin_review_payment(p_payment uuid, p_action text) returns void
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
    perform public.end_refunded_plan(p.id); -- L-11: only the refunded period
  else raise exception 'bad_action' using errcode = '22023'; end if;
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), case p_action when 'approve' then 'payment_approved' when 'reject' then 'payment_rejected' else 'payment_refunded' end, p.id::text,
          jsonb_build_object('user', p.user_id, 'plan', p.plan_id, 'amount', p.amount, 'provider', p.provider));
end $$;
