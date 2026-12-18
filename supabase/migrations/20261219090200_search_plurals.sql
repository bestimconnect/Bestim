-- R3-005: "brakes" (the app's own example) found nothing: a trailing s on a word is dropped before matching (brakes = brake), like the app's offline search.
create or replace function public.search_catalog(q text, p_vehicle_id uuid default null, max_rows integer default 50)
returns table (kind text, id uuid, name_en text, name_ar text, system_id smallint, item_type text, specialist_key text)
language sql stable security invoker set search_path = '' as $$
  with fuel as (select v.fuel_type from public.vehicles v where v.id = p_vehicle_id),
  words as (select array_remove(array(select regexp_replace(x, '(.{3,})s$', E'\\1') from unnest(string_to_array(public.normalize_ar(q), ' ')) x), '') as w),
  hits as (
    select 'job'::text as kind, j.id, j.name_en, j.name_ar, j.system_id, null::text as item_type, j.specialist_key, j.search_text, j.fuel_types, 0 as rank_kind
    from public.job_types j
    union all
    select 'item', c.id, c.name_en, c.name_ar, c.system_id, c.item_type, null, c.search_text, c.fuel_types, 1
    from public.catalog_items c
  )
  select h.kind, h.id, h.name_en, h.name_ar, h.system_id, h.item_type, h.specialist_key
  from hits h, words
  where cardinality(words.w) > 0
    and not exists (select 1 from unnest(words.w) x where position(x in h.search_text) = 0)
    and (h.fuel_types is null or not exists (select 1 from fuel) or (select f.fuel_type from fuel f) = any (h.fuel_types))
  order by (position(words.w[1] in h.search_text) = 1) desc, h.rank_kind, length(h.name_ar), h.name_en
  limit least(greatest(max_rows, 1), 200);
$$;
revoke execute on function public.search_catalog(text, uuid, integer) from public;
grant execute on function public.search_catalog(text, uuid, integer) to anon, authenticated;
