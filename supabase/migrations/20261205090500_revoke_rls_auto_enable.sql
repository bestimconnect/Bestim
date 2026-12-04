-- PT-SEC-3 (QA 2026-11): rls_auto_enable is the event-trigger function that turns RLS on for new tables.
-- Nobody calls it directly, so app roles don't need EXECUTE; the trigger keeps working.
-- team_mcp and widget_action stay callable by anon on purpose: each checks its own key inside (team key hash / widget key).
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
