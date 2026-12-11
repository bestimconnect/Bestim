-- Self-check for 20261211090100_car_lock.sql (Q184). Paste into the dev SQL editor and run: it uses the first user
-- with 2+ live cars, plays them on Basic with an expired Pro, checks every rule, then ROLLS BACK (nothing is kept).
-- Success = "car lock check: ok". Any failure raises with the rule that broke.
begin;
do $$
declare
  uid uuid;
  a uuid; b uuid;
  st jsonb;
  err text;
begin
  select user_id into uid from public.vehicles where deleted_at is null group by user_id having count(*) >= 2 limit 1;
  if uid is null then raise exception 'no user with 2+ cars on this database'; end if;
  select id into a from public.vehicles where user_id = uid and deleted_at is null order by created_at limit 1;
  select id into b from public.vehicles where user_id = uid and deleted_at is null and id <> a order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);

  -- Basic plan, Pro ended yesterday.
  insert into public.user_plans (user_id, plan_id, source, expires_at) values (uid, 'pro', 'admin', now() - interval '1 day')
    on conflict (user_id) do update set plan_id = 'pro', expires_at = now() - interval '1 day';
  update public.plans set is_default = true where id = 'basic'; -- retires Pro as the default (plans_rules)
  if (public.plan_entitlements(uid) ->> 'max_cars')::int <> 1 then raise exception 'basic should allow 1 car'; end if;

  st := public.vehicle_lock_state();
  if not (st ->> 'need_choice')::boolean then raise exception '2 open cars on basic should need a choice: %', st; end if;

  perform public.keep_vehicles(array[a]);
  if (select locked_at from public.vehicles where id = a) is not null then raise exception 'kept car is locked'; end if;
  if (select locked_at from public.vehicles where id = b) is null then raise exception 'other car is not locked'; end if;
  st := public.vehicle_lock_state();
  if (st ->> 'need_choice')::boolean then raise exception 'still asks after choosing: %', st; end if;

  begin
    insert into public.expenses (user_id, vehicle_id, category, amount, expense_date) values (uid, b, 'other', 1, current_date);
    raise exception 'an expense on a locked car was saved';
  exception when others then
    get stacked diagnostics err = message_text;
    if err <> 'vehicle_locked' then raise exception 'expense on locked car: expected vehicle_locked, got %', err; end if;
  end;
  begin
    update public.vehicles set nickname = 'x' where id = b;
    raise exception 'a locked car was edited';
  exception when others then
    get stacked diagnostics err = message_text;
    if err <> 'vehicle_locked' then raise exception 'edit locked car: expected vehicle_locked, got %', err; end if;
  end;
  begin
    perform public.keep_vehicles(array[a, b]);
    raise exception 'kept 2 cars on a 1-car plan';
  exception when others then
    get stacked diagnostics err = message_text;
    if err like 'kept 2%' then raise; end if;
  end;

  -- Subscribed again: everything opens.
  update public.user_plans set expires_at = now() + interval '30 days' where user_id = uid;
  st := public.vehicle_lock_state();
  if (select count(*) from public.vehicles where user_id = uid and locked_at is not null) <> 0 then raise exception 'cars still locked on pro'; end if;
  raise notice 'car lock check: ok';
end $$;
rollback;
