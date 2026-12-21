-- The NFC business card (website /card) is edited in the dashboard. Public to read (app_config), and only this
-- function writes it, so editors cannot touch the other settings. The website checks every field before showing it.
create or replace function public.set_business_card(card jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old_value jsonb;
begin
  if not coalesce(public.can_edit_catalog(), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if card is null or jsonb_typeof(card) <> 'object' or length(card::text) > 20000 then
    raise exception 'bad card' using errcode = '22023';
  end if;
  select value into old_value from public.app_config where key = 'business_card' for update;
  insert into public.app_config (key, value) values ('business_card', card)
    on conflict (key) do update set value = excluded.value;
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), 'business_card_update', 'app_config:business_card',
          jsonb_build_object('admin_email', (select email from auth.users where id = auth.uid()), 'before', old_value, 'after', card));
end $$;
revoke execute on function public.set_business_card(jsonb) from public, anon;
grant execute on function public.set_business_card(jsonb) to authenticated;
