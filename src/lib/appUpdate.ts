/** NEW-18 / decisions Q153: the server's `app_config.app_update` row. */
export type AppUpdate = { min_version: string; required_after: string | null; ios_url: string | null; android_url: string | null };

/** -1, 0 or 1, comparing dotted versions number by number ("1.10.0" > "1.9.2"). */
export function compareVersions(a: string, b: string) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** 'ok': up to date; 'ask': please update, closable; 'must': past required_after, can't be closed. */
export function updateState(version: string, cfg: AppUpdate | null | undefined, now = new Date()): 'ok' | 'ask' | 'must' {
  if (!cfg?.min_version || compareVersions(version, cfg.min_version) >= 0) return 'ok';
  return cfg.required_after && new Date(cfg.required_after) <= now ? 'must' : 'ask';
}
