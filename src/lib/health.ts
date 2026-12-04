import type { PartStatus } from './parts';

/** How much of a part's life is left, 0 to 1 (a late part is 0). Same figure the part rows show as a percentage, and the server's item_health. */
export const partLife = (p: { status: PartStatus }) => (p.status.state === 'overdue' ? 0 : Math.min(1, Math.max(0, p.status.urgency)));

/**
 * The car's health score (0 to 100) and how many parts sit in each state. Weighted average of part life (Q150, spec 2.8,
 * same as the server's car_health): a v2 part carries its system's weight (brakes, tyres = 2). v1 parts have no weight,
 * so they count 1 each (the plain average) until the screens move to v2 parts (BUG-006).
 */
export function carHealth(parts: { status: PartStatus; weight?: number }[]) {
  const late = parts.filter((p) => p.status.state === 'overdue').length;
  const soon = parts.filter((p) => p.status.state === 'soon').length;
  const total = parts.reduce((s, p) => s + (p.weight ?? 1), 0);
  const score = total ? Math.round((parts.reduce((s, p) => s + (p.weight ?? 1) * partLife(p), 0) / total) * 100) : null;
  return { score, late, soon, ok: parts.length - late - soon };
}

export const STATE_COLOR = { ok: '#7DB317', soon: '#E8A317', overdue: '#E0455F' } as const;
