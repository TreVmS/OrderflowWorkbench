/**
 * Market-microstructure measures from Feed trade-classified bars and book
 * snapshots. Aggressor side is observed (not inferred), so VPIN uses exact
 * buy/sell volume instead of bulk-volume classification.
 */

export type FlowBar = { t: number; open: number | null; close: number | null; buy: number; sell: number; volume: number };
export type BookTop = { bids: readonly (readonly [number, number])[]; asks: readonly (readonly [number, number])[] };

/**
 * VPIN (Easley, López de Prado, O'Hara 2012): fill equal-volume buckets in time
 * order, splitting a bar across a boundary pro rata; VPIN is the mean
 * |V_buy − V_sell| / V over the last `window` buckets. `percentile` is the
 * empirical CDF of the current value among every complete window.
 */
export function vpin(bars: readonly FlowBar[], bucketVolume: number, window = 50, minWindowsForPercentile = 1): { value: number | null; percentile: number | null; buckets: number; series: number[] } {
  if (!(bucketVolume > 0)) return { value: null, percentile: null, buckets: 0, series: [] };
  const imbalances: number[] = [];
  let b = 0;
  let s = 0;
  let filled = 0;
  for (const bar of bars) {
    if (!(bar.volume > 0)) continue;
    const buyShare = bar.buy / (bar.buy + bar.sell || 1);
    let remaining = bar.volume;
    while (remaining > 0) {
      const take = Math.min(remaining, bucketVolume - filled);
      b += take * buyShare;
      s += take * (1 - buyShare);
      filled += take;
      remaining -= take;
      if (filled >= bucketVolume - 1e-12) {
        imbalances.push(Math.abs(b - s) / bucketVolume);
        b = 0;
        s = 0;
        filled = 0;
      }
    }
  }
  if (imbalances.length < window) return { value: null, percentile: null, buckets: imbalances.length, series: [] };
  const series: number[] = [];
  let sum = 0;
  for (let i = 0; i < imbalances.length; i++) {
    sum += imbalances[i];
    if (i >= window) sum -= imbalances[i - window];
    if (i >= window - 1) series.push(sum / window);
  }
  const value = series[series.length - 1];
  // A rank among a handful of overlapping windows says little; require ~2 days.
  if (series.length < minWindowsForPercentile) return { value, percentile: null, buckets: imbalances.length, series };
  let below = 0;
  for (const v of series) if (v <= value) below++;
  return { value, percentile: below / series.length, buckets: imbalances.length, series };
}

/**
 * Kyle's λ by OLS of per-bar return (bp) on signed volume (buy − sell):
 * Δp_bp = α + λ·δ. Reported as the move per one standard deviation of net
 * flow (bp), which compares across instruments, with R² and observations.
 */
export function kyleLambda(bars: readonly FlowBar[]): { lambda: number; impactPerSigmaBp: number; r2: number; n: number } | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const p0 = bars[i - 1].close;
    const p1 = bars[i].close;
    if (p0 == null || p1 == null || !(p0 > 0)) continue;
    xs.push(bars[i].buy - bars[i].sell);
    ys.push(((p1 - p0) / p0) * 10_000);
  }
  const n = xs.length;
  if (n < 20) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (!(sxx > 0) || !(syy > 0)) return null;
  const lambda = sxy / sxx;
  return { lambda, impactPerSigmaBp: lambda * Math.sqrt(sxx / (n - 1)), r2: (sxy * sxy) / (sxx * syy), n };
}

/** Roll (1984) effective spread from serial covariance of price changes, bp of mean price. */
export function rollSpread(closes: readonly number[]): number | null {
  const d: number[] = [];
  for (let i = 1; i < closes.length; i++) if (closes[i] > 0 && closes[i - 1] > 0) d.push(closes[i] - closes[i - 1]);
  if (d.length < 30) return null;
  const m = d.reduce((a, b) => a + b, 0) / d.length;
  let cov = 0;
  for (let i = 1; i < d.length; i++) cov += (d[i] - m) * (d[i - 1] - m);
  cov /= d.length - 2;
  if (!(cov < 0)) return null;
  const mean = closes.reduce((a, b) => a + b, 0) / closes.length;
  return ((2 * Math.sqrt(-cov)) / mean) * 10_000;
}

function best(book: BookTop): { pb: number; qb: number; pa: number; qa: number } | null {
  let pb = -Infinity;
  let qb = 0;
  let pa = Infinity;
  let qa = 0;
  for (const [p, q] of book.bids) if (q > 0 && p > pb) { pb = p; qb = q; }
  for (const [p, q] of book.asks) if (q > 0 && p < pa) { pa = p; qa = q; }
  if (!Number.isFinite(pb) || !Number.isFinite(pa) || pa <= pb) return null;
  return { pb, qb, pa, qa };
}

/** Stoikov microprice (size-weighted toward the thinner side) and L1 imbalance. */
export function microprice(book: BookTop): { microprice: number; mid: number; offsetBp: number; imbalance: number } | null {
  const t = best(book);
  if (!t || !(t.qa + t.qb > 0)) return null;
  const mid = (t.pa + t.pb) / 2;
  const mp = (t.pa * t.qb + t.pb * t.qa) / (t.qa + t.qb);
  return { microprice: mp, mid, offsetBp: ((mp - mid) / mid) * 10_000, imbalance: (t.qb - t.qa) / (t.qb + t.qa) };
}

/**
 * Order-flow imbalance (Cont, Kukanov, Stoikov 2014) summed over consecutive
 * top-of-book snapshots of one venue, normalized by the mean L1 depth.
 */
export function orderFlowImbalance(snapshots: readonly BookTop[]): { ofi: number; normalized: number | null; n: number } {
  let ofi = 0;
  let depth = 0;
  let n = 0;
  let prev: ReturnType<typeof best> = null;
  for (const snap of snapshots) {
    const cur = best(snap);
    if (!cur) continue;
    if (prev) {
      const e =
        (cur.pb >= prev.pb ? cur.qb : 0) - (cur.pb <= prev.pb ? prev.qb : 0) - (cur.pa <= prev.pa ? cur.qa : 0) + (cur.pa >= prev.pa ? prev.qa : 0);
      ofi += e;
      n++;
    }
    depth += (cur.qb + cur.qa) / 2;
    prev = cur;
  }
  const meanDepth = n + 1 > 0 ? depth / (n + 1) : 0;
  return { ofi, normalized: meanDepth > 0 ? ofi / meanDepth : null, n };
}
