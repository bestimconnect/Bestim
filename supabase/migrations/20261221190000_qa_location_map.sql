-- DB-04: the "Where people log" map. Ahmed decided (replaces Q199) that the dashboard shows single points (~100 m).
-- Owner and admin only, and a point never carries who saved it.
create function public.admin_location_points(p_days integer default 365, p_kind text default null)
returns table (lat numeric, lng numeric, kind text, day date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select l.lat, l.lng, l.kind, (l.created_at at time zone 'Africa/Cairo')::date
    from public.log_locations l
    where l.created_at > now() - make_interval(days => least(greatest(p_days, 1), 366)) and (p_kind is null or l.kind = p_kind)
    order by l.created_at desc limit 20000; -- ponytail: newest 20,000; cluster in the database when there are more
end $$;

-- "How many people" for a clicked circle: only a count comes out. p_points = [[lat, lng], ...].
create function public.admin_location_people(p_points jsonb, p_days integer default 365, p_kind text default null) returns bigint
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select count(distinct l.user_id) from public.log_locations l
    where l.created_at > now() - make_interval(days => least(greatest(p_days, 1), 366)) and (p_kind is null or l.kind = p_kind)
      and (l.lat, l.lng) in (select (e ->> 0)::numeric, (e ->> 1)::numeric from jsonb_array_elements(p_points) e));
end $$;
revoke execute on function public.admin_location_points(integer, text), public.admin_location_people(jsonb, integer, text) from public, anon;
grant execute on function public.admin_location_points(integer, text), public.admin_location_people(jsonb, integer, text) to authenticated;

-- The list under the map is for the same two roles.
create or replace function public.admin_location_areas() returns table (lat numeric, lng numeric, records bigint, people bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_role(array['owner', 'admin']) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select round(l.lat, 1), round(l.lng, 1), count(*), count(distinct l.user_id)
    from public.log_locations l where l.created_at > now() - interval '12 months'
    group by 1, 2 having count(*) >= 3 order by 3 desc limit 100;
end $$;
