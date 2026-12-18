-- The payment functions run as the server (service role); new tables need the grants spelled out.
grant select, insert, update on public.payments to service_role;
grant select on public.payment_settings, public.payment_manual, public.coupons, public.plans to service_role;
grant execute on function public.price_quote(uuid, text, text, text), public.grant_paid_plan(uuid), public.end_refunded_plan(uuid) to service_role;
