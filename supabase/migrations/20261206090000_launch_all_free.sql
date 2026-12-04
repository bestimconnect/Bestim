-- Launch decision (Shady, 2026-12-04, Q182): every account gets every feature, no prices, nothing to buy.
-- Why: Apple guideline 3.1.1 rejects paid digital features that are not sold through Apple's in-app purchase, and the
-- app has no payments yet. Pro becomes the one free default plan; the other plans are hidden and nobody stays on them.
-- Undo later from the dashboard Plans page (prices, default, active switches) once in-app purchase exists.

-- 1. Pro is the default (the plans_rules trigger retires the old default) and free, with no trial.
update public.plans
   set is_default = true, is_popular = false, price_monthly = 0, price_yearly = 0, trial_days = 0
 where id = 'pro';

-- 2. Hide every other plan from the app and the website.
update public.plans set is_active = false where id <> 'pro';

-- 3. A user's own plan row wins over the default (plan_entitlements), so move everyone onto Pro, open-ended.
update public.user_plans set plan_id = 'pro', expires_at = null where plan_id <> 'pro' or expires_at is not null;
