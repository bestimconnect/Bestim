-- Record book v2 (docs/RECORD-BOOK-V2-DESIGN.md 3.2, 3.3, 3.8), migration 2: the v1 record rules get a home on visits.
-- * visits.source (admin stats: voice / by hand / widget) and visits.needs_review (an odd odometer reading, v1 status).
-- * tracked_items.snoozed_until replaces the snooze rows in reminders (the copy of live snoozes runs in migration 4,
--   after the backfill has made the tracked items).
-- * visit_corrections: the 24-hour rule's trail (Q149). A visit has nested jobs, so a correction keeps the visit before and
--   after (same JSON shape as save_visit takes, see visit_snapshot()) instead of field-by-field rows.
-- * Protected columns on visits (created_at drives the 24-hour rule, needs_review is the badge buyers trust).
-- * guard_odometer lets our own "step the reading back" through (soft_delete_visit runs at trigger depth 1).
-- * Copies of old logs are never capped: the log itself already passed the plan's cap.

alter table public.visits
  add column source text not null default 'manual' check (source in ('manual', 'voice', 'widget')),
  add column needs_review boolean not null default false;

alter table public.tracked_items add column snoozed_until date;

create index visits_created on public.visits (created_at);              -- admin "records in 7 days"
create index visits_user_created on public.visits (user_id, created_at desc); -- admin user page

-- ─── Corrections ─────────────────────────────────────────────────────────────
create table public.visit_corrections (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  before jsonb not null,
  after jsonb not null,
  corrected_at timestamptz not null default now(),
  corrected_by uuid default auth.uid() references public.profiles(id) on delete set null,
  legacy_correction_id uuid unique -- a log_corrections row copied by copy_log_to_visit() (re-runs skip it)
);
create index visit_corrections_visit on public.visit_corrections (visit_id);
alter table public.visit_corrections enable row level security;
-- Reached through the (visible) visit, like jobs. Written by save_visit (security invoker), so insert is granted too.
create policy "own visit corrections read" on public.visit_corrections for select to authenticated
  using (visit_id in (select v.id from public.visits v));
create policy "own visit corrections insert" on public.visit_corrections for insert to authenticated
  with check (visit_id in (select v.id from public.visits v) and corrected_by = (select auth.uid()));
grant select, insert on public.visit_corrections to authenticated;

-- ─── Protected columns ───────────────────────────────────────────────────────
-- Same rule as before for vehicles and maintenance_logs. Visits: from the API, created_at and needs_review are set by us.
-- save_visit (security invoker, so current_user = authenticated) sets needs_review under the transaction flag
-- bestim.visit_system, which only our functions set (set_config is not reachable through the API).
create or replace function public.guard_system_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_table_name = 'vehicles' then
    if tg_op = 'INSERT' then
      new.removed_records := 0;
    elsif new.removed_records is distinct from old.removed_records then
      raise exception 'protected_field' using errcode = '42501';
    end if;
  elsif tg_table_name = 'visits' then
    if coalesce(current_setting('bestim.visit_system', true), '') = 'on' then return new; end if;
    if tg_op = 'INSERT' then
      new.created_at := now();
      new.needs_review := false;
    elsif (new.created_at, new.needs_review, new.legacy_log_id) is distinct from (old.created_at, old.needs_review, old.legacy_log_id) then
      raise exception 'protected_field' using errcode = '42501';
    end if;
  else -- maintenance_logs
    if tg_op = 'INSERT' then
      new.created_at := now();
      new.status := 'verified'; -- log_odometer (runs after this trigger, names sort) still flags a suspicious reading
    elsif (new.created_at, new.status, new.source) is distinct from (old.created_at, old.status, old.source) then
      raise exception 'protected_field' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_system_columns() from public, anon, authenticated;
create trigger guard_system_columns before insert or update on public.visits
  for each row execute function public.guard_system_columns();

-- ─── The reading never goes down by hand (Q101), except our own step-back ────
create or replace function public.guard_odometer() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.current_odometer < old.current_odometer and pg_trigger_depth() = 1
     and coalesce(current_setting('bestim.stepback', true), '') <> 'on' then
    raise exception 'lower_reading';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_odometer() from public, anon, authenticated;

-- ─── Caps: a copy of an old log is not a new record ─────────────────────────
drop trigger visits_cap on public.visits;
create trigger visits_cap before insert on public.visits for each row when (new.legacy_log_id is null)
  execute function public.cap_rows(10000, 'max_logs');
