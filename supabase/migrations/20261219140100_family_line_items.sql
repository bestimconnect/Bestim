-- Line items followed "any job I can see"; with shared cars that would let a driver edit another person's lines. Write only on your own visits.
drop policy "own line items" on public.line_items;
create policy "read line items" on public.line_items for select to authenticated using (job_id in (select j.id from public.jobs j));
create policy "write own line items" on public.line_items for insert to authenticated
  with check (job_id in (select j.id from public.jobs j join public.visits v on v.id = j.visit_id where v.user_id = (select auth.uid())));
create policy "update own line items" on public.line_items for update to authenticated
  using (job_id in (select j.id from public.jobs j join public.visits v on v.id = j.visit_id where v.user_id = (select auth.uid())))
  with check (job_id in (select j.id from public.jobs j join public.visits v on v.id = j.visit_id where v.user_id = (select auth.uid())));
create policy "delete own line items" on public.line_items for delete to authenticated
  using (job_id in (select j.id from public.jobs j join public.visits v on v.id = j.visit_id where v.user_id = (select auth.uid())));
