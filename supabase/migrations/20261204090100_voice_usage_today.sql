-- NEW-01: process-voice-log now checks the daily limit first and charges a voice credit only after the AI
-- returned at least one record, so silence, empty and failed results cost nothing.
-- Reads the caller's own count for today (Cairo time, as bump_voice_usage counts it). 0 when there is no row yet.
create function public.voice_usage_today() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select count from public.voice_usage
    where user_id = auth.uid() and day = (now() at time zone 'Africa/Cairo')::date), 0);
$$;
revoke execute on function public.voice_usage_today() from public, anon;
grant execute on function public.voice_usage_today() to authenticated;
