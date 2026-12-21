-- QA logic L-21: the privacy page says places are kept 12 months. The app only cleared a person's old points on their
-- next save, so a nightly job does it for everyone.
create extension if not exists pg_cron;
select cron.schedule('bestim-location-purge', '37 3 * * *', $$delete from public.log_locations where created_at < now() - interval '12 months'$$);
