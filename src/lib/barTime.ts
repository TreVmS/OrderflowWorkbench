/** Bar duration in seconds for canonical timeframe strings (e.g. 1m, 5m, 4h). */
export function barTimeframeSec(tf: string): number {
  const m = tf.match(/^(\d+)(m|h|d)$/);
  if (!m) return 60;
  const n = Number(m[1]);
  if (m[2] === "m") return n * 60;
  if (m[2] === "h") return n * 3600;
  return n * 86_400;
}

/**
 * Lower bound for Feed history queries (`from=`).
 * Live chart fetches should omit `from` (API returns the newest `limit` rows).
 * If `from` is sent without `to`, the API still takes the newest window.
 */
export function historyFromIso(timeframe: string, limit: number, padBars = 4): string {
  const bars = Math.max(1, limit) + Math.max(0, padBars);
  const ms = bars * barTimeframeSec(timeframe) * 1000;
  return new Date(Date.now() - ms).toISOString();
}

/** Normalize bar open timestamps (ISO string, sec, or ms) to unix seconds. */
export function barOpenUnixSec(ts: string | number): number {
  if (typeof ts === "number") {
    const ms = ts < 1e12 ? ts * 1000 : ts;
    return Math.floor(ms / 1000);
  }
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : 0;
}

export function barOpenIso(ts: string | number): string {
  return new Date(barOpenUnixSec(ts) * 1000).toISOString();
}
