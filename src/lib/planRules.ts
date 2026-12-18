import type { Entitlements, Feature, Limit, Plan } from './entitlements';

// The plan rules with no app dependencies, so planRules.check.ts can run them in plain node.

/** Is the feature on? Permissive without a plan; a plan that doesn't list it means off (same as the database). */
export const can = (ent: Entitlements | null | undefined, f: Feature) => !ent?.plan_id || ent.entitlements?.[f] === true;
/** The plan's limit, or null for none. */
export const limit = (ent: Entitlements | null | undefined, k: Limit) => (ent?.plan_id ? ent.entitlements?.[k] ?? null : null);
/** Plans after `mineId` in the list (all of them when the user's plan is unknown). */
export const plansAbove = (plans: Plan[], mineId?: string) => plans.slice(plans.findIndex((p) => p.id === mineId) + 1);
/** The cheapest plan above the user's that has the feature on. */
export const planWith = (plans: Plan[], mineId: string | undefined, f: Feature) => plansAbove(plans, mineId).find((p) => p.entitlements[f] === true);
/** The nearest plan above the user's that lifts the limit. */
export const planRaising = (plans: Plan[], mine: Plan | undefined, k?: Limit) =>
  plansAbove(plans, mine?.id).find((p) => !k || !mine || p.entitlements[k] == null || (mine.entitlements[k] != null && p.entitlements[k]! > mine.entitlements[k]!));
/** The plan a trial would start (the first one that has trial days), when this account may still take it. */
export const trialPlan = (plans: Plan[], ent?: Entitlements | null) => (ent?.trial_used ? undefined : plans.find((p) => p.trial_days > 0));

/**
 * The price in force: the sale price when this plan's sale is on (it comes from the server already filtered), else the normal one.
 * `pct` is never typed by the admin: floor((price - sale) / price * 100); no sale, or 0 %, shows none. A free plan has no sale.
 */
export function priceNow(p: Plan, yearly = false): { price: number | null; was: number | null; pct: number | null; endsAt: string | null } {
  const price = (yearly ? p.price_yearly : p.price_monthly) ?? null;
  const sale = yearly ? p.sale?.yearly : p.sale?.monthly;
  if (!price || sale == null || sale <= 0 || sale >= price) return { price, was: null, pct: null, endsAt: null };
  const pct = Math.floor(((price - sale) / price) * 100);
  return { price: sale, was: price, pct: pct > 0 ? pct : null, endsAt: p.sale!.ends_at };
}
