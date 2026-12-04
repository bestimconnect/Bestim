-- Phase 8 review (P8-01): production already holds visit copies from the 2026-11-21 backfill, and
-- backfill_v2_from_logs() only copies logs that have no visit yet. Re-copy every log so the existing copies pick up
-- needs_review, source (voice/widget), edits made since, and the 36-pair job map (copy_log_to_visit upserts by
-- legacy_log_id and rebuilds its job/line items/expense link, so running it again is safe).
-- Before the new app ships, no visit is edited in the new app, so nothing newer is overwritten (design 3.7).
do $$
declare l public.maintenance_logs;
begin
  for l in select * from public.maintenance_logs order by created_at loop
    perform public.copy_log_to_visit(l);
  end loop;
end $$;

-- Snoozes again, now that every copy has its mapped job (same statement as log_to_visit; safe to repeat).
update public.tracked_items t set snoozed_until = r.due_date
from public.reminders r
join public.service_type_job_map m on m.service_type_id = r.service_type_id
where r.status = 'dismissed' and r.due_date > (now() at time zone 'Africa/Cairo')::date
  and t.vehicle_id = r.vehicle_id and t.job_type_id = m.job_type_id;
