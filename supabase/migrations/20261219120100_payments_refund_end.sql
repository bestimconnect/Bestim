-- The Paymob refund message ends the plan the way an admin refund does.
create function public.end_refunded_plan(p_payment uuid) returns void
language sql security definer set search_path = '' as $$
  update public.user_plans u set expires_at = now(), updated_at = now()
  from public.payments p where p.id = p_payment and p.status = 'refunded' and u.user_id = p.user_id and u.plan_id = p.plan_id;
$$;
revoke execute on function public.end_refunded_plan(uuid) from public, anon, authenticated;
