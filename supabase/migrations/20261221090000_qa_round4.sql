-- QA round 4.
-- R4-B-14: the refund page still said everything is free; Pro is sold now.
update public.site_pages set
  body_ar = replace(body_ar, 'كل مزايا بستيم مجانية دلوقتي. لما الباقات المدفوعة تبدأ، القواعد دي هي اللي هتمشي.', 'القواعد دي بتمشي على أي اشتراك مدفوع في بستيم.'),
  body_en = replace(body_en, 'Every Bestim feature is free for now. When paid plans start, these rules apply.', 'These rules apply to every paid Bestim subscription.')
where slug = 'refund';

-- R4-B-05: deleting a record that is not yours answers 404, not a server error (500).
create or replace function public.soft_delete_visit(p_visit_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.visits;
begin
  update public.visits set deleted_at = now()
  where id = p_visit_id and user_id = (select auth.uid()) and deleted_at is null
  returning * into v;
  if v.id is null then raise exception 'not found' using errcode = 'PT404'; end if;
  delete from public.expenses where visit_id = v.id;
  -- Q155: a record removed after its first day counts in "records removed".
  if v.created_at < now() - interval '24 hours' then
    update public.vehicles set removed_records = removed_records + 1 where id = v.vehicle_id;
  end if;
  if v.odometer is not null then
    perform set_config('bestim.visit_system', 'on', true);
    perform public.step_back_reading(v.vehicle_id, v.odometer, 0, v.id);
    perform set_config('bestim.visit_system', '', true);
  end if;
  perform public.recompute_tracked(v.vehicle_id);
end $$;
