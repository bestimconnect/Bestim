-- Phase 8 review (P8-04): the 24-hour rule (Q98/Q149) for visits was only inside save_visit. Through the API an owner
-- could still change a visit older than 24 hours, or its jobs and prices, with no correction row. Same idea as
-- guard_log_edit: direct changes from the API (authenticated/anon) to an old visit are refused; save_visit sets
-- bestim.visit_system (the API can't), and security definer functions (soft delete, share copy, log copy) run as owner.
create or replace function public.guard_visit_edit() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  made timestamptz;
begin
  if current_user not in ('authenticated', 'anon') then return coalesce(new, old); end if;
  if coalesce(current_setting('bestim.visit_system', true), '') = 'on' then return coalesce(new, old); end if;
  if tg_table_name = 'visits' then
    made := old.created_at;
  else
    if tg_table_name = 'jobs' then
      v_id := coalesce(new.visit_id, old.visit_id);
    else
      select j.visit_id into v_id from public.jobs j where j.id = coalesce(new.job_id, old.job_id);
    end if;
    select v.created_at into made from public.visits v where v.id = v_id;
  end if;
  if made is not null and made < now() - interval '24 hours' then
    raise exception 'needs_reason' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.guard_visit_edit() from public, anon, authenticated;

drop trigger if exists guard_visit_edit on public.visits;
create trigger guard_visit_edit before update on public.visits
  for each row execute function public.guard_visit_edit();
drop trigger if exists guard_visit_edit on public.jobs;
create trigger guard_visit_edit before insert or update or delete on public.jobs
  for each row execute function public.guard_visit_edit();
drop trigger if exists guard_visit_edit on public.line_items;
create trigger guard_visit_edit before insert or update or delete on public.line_items
  for each row execute function public.guard_visit_edit();
