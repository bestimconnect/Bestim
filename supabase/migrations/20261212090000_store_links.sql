-- Store links (website badges and the app's "please update" sheet) become editable in the dashboard.
-- A function, not a table grant: editors can change the three links and nothing else in app_config (not min_version).
create or replace function public.set_store_links(ios text, android text, gallery text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old_value jsonb;
  new_value jsonb;
begin
  if not coalesce(public.can_edit_catalog(), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(array[ios, android, gallery]) u where u <> '' and (u !~ '^https://[^[:space:]]+$' or length(u) > 300)) then
    raise exception 'links must start with https://' using errcode = '22023';
  end if;
  select value into old_value from public.app_config where key = 'app_update' for update;
  new_value := old_value || jsonb_build_object('ios_url', nullif(ios, ''), 'android_url', nullif(android, ''), 'gallery_url', nullif(gallery, ''));
  update public.app_config set value = new_value where key = 'app_update';
  insert into public.admin_audit_log (admin_id, action, target, detail)
  values (auth.uid(), 'store_links_update', 'app_config:app_update',
          jsonb_build_object('admin_email', (select email from auth.users where id = auth.uid()), 'before', old_value, 'after', new_value));
end $$;
revoke execute on function public.set_store_links(text, text, text) from public, anon;
grant execute on function public.set_store_links(text, text, text) to authenticated;
