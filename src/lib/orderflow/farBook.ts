/**
 * Far order book: resting orders across the whole price range, not only near the market.
 * Stored books keep ~100–200 levels a side, which on BTC is a few hundred dollars. A few venues publish
 * the whole book (Coinbase) or a coarse wide one (Hyperliquid); those are binned in price here so a chart
 * zoomed out to ±50% can still show where large limit orders rest.
 */

export type FarBin = { lo: number; hi: number; qty: number };
export type FarSource = { source: string; at: number; bids: FarBin[]; asks: FarBin[] };
export type FarBook = { symbol: string; mid: number | null; sources: FarSource[] };

/** Geometric bin edges: each bin is `step` (e.g. 0.001 = 0.1%) wider than the one before it, away from `mid`. */
export function binFar(levels: [number, number][], mid: number, side: "bid" | "ask", step = 0.001, maxSpan = 0.8): FarBin[] {
  const bins = new Map<number, number>();
  const g = Math.log1p(step);
  for (const [price, qty] of levels) {
    if (!(price > 0) || !(qty > 0) || !Number.isFinite(price) || !Number.isFinite(qty)) continue;
    if (side === "bid" ? price > mid : price < mid) continue;
    if (Math.abs(price / mid - 1) > maxSpan) continue;
    const k = Math.floor(Math.log(price / mid) / g + 1e-9);
    bins.set(k, (bins.get(k) ?? 0) + qty);
  }
  return [...bins].sort((a, b) => a[0] - b[0]).map(([k, qty]) => ({ lo: mid * Math.exp(k * g), hi: mid * Math.exp((k + 1) * g), qty }));
}

/** Resting quantity of the far book per price row [lo, hi) of a chart grid: bins are split pro rata over the rows they cross. */
export function farToRows(bins: FarBin[], rowLo: number, rowHi: number): number {
  let q = 0;
  for (const b of bins) {
    const lo = Math.max(b.lo, rowLo), hi = Math.min(b.hi, rowHi);
    if (hi > lo && b.hi > b.lo) q += (b.qty * (hi - lo)) / (b.hi - b.lo);
  }
  return q;
}

/** Bins outside the price range the near book already covers (so the same order is never counted twice). */
export function outsideCoverage(bins: FarBin[], lo: number, hi: number): FarBin[] {
  const out: FarBin[] = [];
  for (const b of bins) {
    if (b.hi <= lo || b.lo >= hi) { out.push(b); continue; }
    const span = b.hi - b.lo;
    if (b.lo < lo) out.push({ lo: b.lo, hi: lo, qty: (b.qty * (lo - b.lo)) / span });
    if (b.hi > hi) out.push({ lo: hi, hi: b.hi, qty: (b.qty * (b.hi - hi)) / span });
  }
  return out;
}
