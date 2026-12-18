-- Round 1.3 phase 9: a family car. One owner, up to 4 more people ("drivers") who see the car and add their own records.
-- Drivers: read everything on the car, add visits / expenses / readings, edit only their own records, never edit or delete the car,
-- never share it. The owner keeps every record even if the driver leaves or deletes their account (records move to the owner).

-- ─── Who may use a car ───
create table public.vehicle_members (
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (vehicle_id, user_id)
);
create index vehicle_members_user on public.vehicle_members (user_id);
-- An invite is a short code shown once to the owner. Only its hash is stored. Single use, 48 hours.
create table public.vehicle_invites (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null default now() + interval '48 hours',
  used_by uuid references public.profiles(id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
-- Wrong codes are counted so a code cannot be guessed (10 misses an hour, then the door stays shut).
create table public.invite_failures (user_id uuid not null references public.profiles(id) on delete cascade, at timestamptz not null default now());
create index invite_failures_user on public.invite_failures (user_id, at);

alter table public.vehicle_members enable row level security;
alter table public.vehicle_invites enable row level security;
alter table public.invite_failures enable row level security; -- no policy: nobody reads it directly

create function public.is_vehicle_owner(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vehicles where id = v and user_id = (select auth.uid()) and deleted_at is null);
$$;
create function public.can_use_vehicle(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vehicles x where x.id = v and x.deleted_at is null
    and (x.user_id = (select auth.uid()) or exists (select 1 from public.vehicle_members m where m.vehicle_id = x.id and m.user_id = (select auth.uid()))));
$$;
revoke execute on function public.is_vehicle_owner(uuid), public.can_use_vehicle(uuid) from public, anon;
grant execute on function public.is_vehicle_owner(uuid), public.can_use_vehicle(uuid) to authenticated;

create policy "see my membership or my car's" on public.vehicle_members for select to authenticated
  using ((select auth.uid()) = user_id or public.is_vehicle_owner(vehicle_id));
create policy "owner sees invites" on public.vehicle_invites for select to authenticated using (public.is_vehicle_owner(vehicle_id));
grant select on public.vehicle_members, public.vehicle_invites to authenticated; -- writes only through the functions below

-- ─── Every rule that said "my car" now means "a car I may use"; owner-only things keep the strict check ───
create or replace function public.owns_vehicle(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select public.can_use_vehicle(v); $$;

drop policy "own shares insert" on public.vehicle_shares;
drop policy "own shares update" on public.vehicle_shares;
create policy "own shares insert" on public.vehicle_shares for insert to authenticated
  with check ((select auth.uid()) = shared_by and public.is_vehicle_owner(vehicle_id) and public.my_feature('share_history'));
create policy "own shares update" on public.vehicle_shares for update to authenticated
  using ((select auth.uid()) = shared_by) with check ((select auth.uid()) = shared_by and public.is_vehicle_owner(vehicle_id));

-- Cars: members can see the car and move its odometer (a new reading), nothing else.
create policy "members read vehicle" on public.vehicles for select to authenticated using (public.can_use_vehicle(id));
create policy "members update vehicle" on public.vehicles for update to authenticated
  using (public.can_use_vehicle(id) and deleted_at is null) with check (public.can_use_vehicle(id) and deleted_at is null);
create function public.vehicles_member_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and old.user_id is distinct from (select auth.uid()) and not public.is_admin() then
    if new.user_id is distinct from old.user_id
       or (to_jsonb(new) - 'current_odometer' - 'odometer_updated_at' - 'updated_at') is distinct from (to_jsonb(old) - 'current_odometer' - 'odometer_updated_at' - 'updated_at') then
      raise exception 'owner_only' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger a_member_guard before update on public.vehicles for each row execute function public.vehicles_member_guard();

-- Records: everyone on the car reads them all; writing stays "your own rows" (the existing policies, now valid on a shared car).
create policy "family reads visits" on public.visits for select to authenticated using (deleted_at is null and public.can_use_vehicle(vehicle_id));
create policy "family reads expenses" on public.expenses for select to authenticated using (public.can_use_vehicle(vehicle_id));
create policy "family reads readings" on public.odometer_readings for select to authenticated using (public.can_use_vehicle(vehicle_id));
create policy "family reads logs" on public.maintenance_logs for select to authenticated using (public.can_use_vehicle(vehicle_id));
-- Jobs inherited "whatever visit I can see": now that includes other people's, so writing is limited to visits I made.
drop policy "own jobs" on public.jobs;
create policy "read jobs" on public.jobs for select to authenticated using (visit_id in (select v.id from public.visits v));
create policy "write own jobs" on public.jobs for insert to authenticated with check (visit_id in (select v.id from public.visits v where v.user_id = (select auth.uid())));
create policy "update own jobs" on public.jobs for update to authenticated
  using (visit_id in (select v.id from public.visits v where v.user_id = (select auth.uid())))
  with check (visit_id in (select v.id from public.visits v where v.user_id = (select auth.uid())));
create policy "delete own jobs" on public.jobs for delete to authenticated using (visit_id in (select v.id from public.visits v where v.user_id = (select auth.uid())));

-- Receipt photos: you may read the files of anyone you share a car with.
create function public.shares_a_car_with(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.vehicles x
    where x.deleted_at is null
      and (x.user_id = other or exists (select 1 from public.vehicle_members m where m.vehicle_id = x.id and m.user_id = other))
      and public.can_use_vehicle(x.id));
$$;
revoke execute on function public.shares_a_car_with(uuid) from public, anon;
grant execute on function public.shares_a_car_with(uuid) to authenticated;
create policy "family receipts read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and public.shares_a_car_with(((storage.foldername(name))[1])::uuid));

-- ─── Records outlive the person: they move to the car's owner ───
create function public.hand_records_to_owner(p_user uuid, p_vehicle uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('bestim.visit_system', 'on', true);
  update public.visits s set user_id = v.user_id from public.vehicles v where s.vehicle_id = v.id and s.user_id = p_user and v.user_id <> p_user and (p_vehicle is null or v.id = p_vehicle);
  update public.expenses s set user_id = v.user_id from public.vehicles v where s.vehicle_id = v.id and s.user_id = p_user and v.user_id <> p_user and (p_vehicle is null or v.id = p_vehicle);
  update public.odometer_readings s set user_id = v.user_id from public.vehicles v where s.vehicle_id = v.id and s.user_id = p_user and v.user_id <> p_user and (p_vehicle is null or v.id = p_vehicle);
  update public.maintenance_logs s set user_id = v.user_id from public.vehicles v where s.vehicle_id = v.id and s.user_id = p_user and v.user_id <> p_user and (p_vehicle is null or v.id = p_vehicle);
end $$;
revoke execute on function public.hand_records_to_owner(uuid, uuid) from public, anon, authenticated;
-- Whatever way an account goes (the app, the dashboard, the purge), a driver's records on other people's cars are handed over first.
create function public.profile_delete_hand_over() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform public.hand_records_to_owner(old.id); return old; end $$;
create trigger a_hand_over before delete on public.profiles for each row execute function public.profile_delete_hand_over();

-- ─── Owner: invite, remove. Driver: join, leave. ───
create function public.create_vehicle_invite(p_vehicle uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
begin
  if not public.is_vehicle_owner(p_vehicle) then raise exception 'owner_only' using errcode = '42501'; end if;
  if not public.my_feature('family_garage') then raise exception 'not_in_plan' using errcode = 'P0001'; end if;
  -- the owner + members + invites still open must stay within 5 people
  if 1 + (select count(*) from public.vehicle_members where vehicle_id = p_vehicle)
       + (select count(*) from public.vehicle_invites where vehicle_id = p_vehicle and used_at is null and expires_at > now()) >= 5 then
    raise exception 'family_full' using errcode = 'P0001';
  end if;
  insert into public.vehicle_invites (vehicle_id, created_by, code_hash) values (p_vehicle, auth.uid(), encode(sha256(convert_to(v_code, 'utf8')), 'hex'));
  return v_code;
end $$;

create function public.accept_vehicle_invite(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.vehicle_invites; me uuid := auth.uid(); v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if me is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if (select count(*) from public.invite_failures where user_id = me and at > now() - interval '1 hour') >= 10 then raise exception 'too_many_tries' using errcode = 'P0001'; end if;
  select * into inv from public.vehicle_invites where code_hash = encode(sha256(convert_to(v_code, 'utf8')), 'hex') and used_at is null and expires_at > now() for update;
  if not found then
    insert into public.invite_failures (user_id) values (me);
    raise exception 'bad_code' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.vehicles where id = inv.vehicle_id and (user_id = me or deleted_at is not null)) then raise exception 'bad_code' using errcode = 'P0001'; end if;
  if 1 + (select count(*) from public.vehicle_members where vehicle_id = inv.vehicle_id) >= 5 then raise exception 'family_full' using errcode = 'P0001'; end if;
  insert into public.vehicle_members (vehicle_id, user_id) values (inv.vehicle_id, me) on conflict do nothing;
  update public.vehicle_invites set used_by = me, used_at = now() where id = inv.id;
  return inv.vehicle_id;
end $$;

create function public.remove_vehicle_member(p_vehicle uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- the owner removes anyone; a driver can only remove themselves
  if not (public.is_vehicle_owner(p_vehicle) or p_user = auth.uid()) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform public.hand_records_to_owner(p_user, p_vehicle);
  delete from public.vehicle_members where vehicle_id = p_vehicle and user_id = p_user;
end $$;

create function public.cancel_vehicle_invite(p_invite uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.vehicle_invites i where i.id = p_invite and i.used_at is null and public.is_vehicle_owner(i.vehicle_id);
$$;

-- Names for the people on a car (first name only), for anyone who may use it.
create function public.vehicle_people(p_vehicle uuid) returns table (user_id uuid, name text, is_owner boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, split_part(coalesce(nullif(trim(p.full_name), ''), ''), ' ', 1), (p.id = v.user_id)
  from public.vehicles v
  join public.profiles p on p.id = v.user_id or p.id in (select m.user_id from public.vehicle_members m where m.vehicle_id = v.id)
  where v.id = p_vehicle and public.can_use_vehicle(v.id);
$$;
revoke execute on function public.create_vehicle_invite(uuid), public.accept_vehicle_invite(text), public.remove_vehicle_member(uuid, uuid),
  public.cancel_vehicle_invite(uuid), public.vehicle_people(uuid) from public, anon;
grant execute on function public.create_vehicle_invite(uuid), public.accept_vehicle_invite(text), public.remove_vehicle_member(uuid, uuid),
  public.cancel_vehicle_invite(uuid), public.vehicle_people(uuid) to authenticated;

-- The plan switch (dashboard Plans > Family garage) is live now: on for Pro and Max.
update public.plans set entitlements = entitlements || jsonb_build_object('family_garage', id in ('pro', 'max'));
