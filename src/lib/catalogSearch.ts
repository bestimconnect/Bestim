import { fold } from './search.ts';

// Local catalog search (flow 14): pure, so `node --experimental-strip-types src/lib/catalogSearch.check.ts` runs it.
// Every word of the query must appear in the job's or part's names or aliases (Arabic spelling variants folded, like search_catalog on the server).
// Ranking: exact name/alias, then name/alias starting with the word, then due now on this car, then the user's recents, then jobs before parts, then A-Z.

export type CatalogJob = { id: string; name_en: string; name_ar: string; aliases: string[]; specialist_key: string; system_id: number | null; suggested_items: string[]; tracked: boolean; fuel_types: string[] | null };
export type CatalogPart = { id: string; name_en: string; name_ar: string; aliases: string[]; system_id: number | null; subsystem?: string | null; subsystem_ar?: string | null; group_name?: string | null; group_ar?: string | null; item_type: string; fuel_types: string[] | null };
export type CatalogSystem = { id: number; name_en: string; name_ar: string; sort: number };
export type Hit = { kind: 'job'; row: CatalogJob; alias?: string } | { kind: 'item'; row: CatalogPart; alias?: string };

export type Boost = { due?: Set<string>; recent?: Map<string, number> };

const labels = (r: { name_en: string; name_ar: string; aliases: string[] }) => [r.name_ar, r.name_en, ...r.aliases];
const words = (q: string) => q.split(/\s+/).map((x) => fold(x).replace(/(.{3,})s$/, '$1')).filter(Boolean); // R3-005: brakes = brake

export function searchCatalog(q: string, jobs: CatalogJob[], parts: CatalogPart[], fuel?: string | null, boost: Boost = {}, limit = 30): Hit[] {
  const w = words(q);
  if (!w.length) return [];
  const ok = (r: { fuel_types: string[] | null }) => !fuel || !r.fuel_types || r.fuel_types.includes(fuel);
  const scored: { hit: Hit; score: number; name: string }[] = [];
  const consider = (hit: Hit) => {
    const r = hit.row;
    const folded = labels(r).map(fold);
    const all = folded.join(' ');
    if (!w.every((x) => all.includes(x))) return;
    const alias = r.aliases.find((a) => w.some((x) => fold(a).includes(x) && !fold(r.name_ar).includes(x) && !fold(r.name_en).includes(x)));
    const exact = folded.some((f) => f === w.join(''));
    const starts = folded.some((f) => f.startsWith(w[0]));
    const score = (exact ? 100 : 0) + (starts ? 50 : 0) + (boost.due?.has(r.id) ? 20 : 0) + Math.min(boost.recent?.get(r.id) ?? 0, 10) + (hit.kind === 'job' ? 5 : 0);
    scored.push({ hit: { ...hit, alias } as Hit, score, name: r.name_en });
  };
  for (const j of jobs) if (ok(j)) consider({ kind: 'job', row: j });
  for (const p of parts) if (ok(p)) consider({ kind: 'item', row: p });
  const seen = new Set<string>();
  return scored
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map((s) => s.hit)
    .filter((h) => !seen.has(sameName(h)) && !!seen.add(sameName(h)))
    .slice(0, limit);
}

/** The catalog holds a few parts twice under one Arabic name (Air filter, Air Filter, Engine air filter = "فلتر هوا"): search lists the best-ranked one only (BUG-028). */
export const sameName = (h: { kind: string; name_ar?: string; row?: { name_ar: string } }) => `${h.kind}:${fold(h.row?.name_ar ?? h.name_ar ?? '')}`;
