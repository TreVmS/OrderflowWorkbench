import type { WireBook } from "@/lib/orderflow/wire";

/**
 * Resting limit orders per footprint bar and row, kept apart from executed
 * volume. For each bar the book samples that fall inside it are averaged per
 * venue (a venue sampled 60 times does not outweigh one sampled 20 times) and
 * then summed across the enabled venues.
 */
export type RestingBar = {
  t: number;
  /** row level → mean resting quantity (bids + asks) */
  rows: Map<number, number>;
  /** row level → mean resting bid quantity; asks are rows − bids */
  bids: Map<number, number>;
  samples: number;
};

export function restingByBar(
  frames: readonly WireBook[],
  bars: readonly { t: number; tEnd: number }[],
  levelOf: (price: number) => number,
  venueMask: readonly boolean[] = [],
): Map<number, RestingBar> {
  const out = new Map<number, RestingBar>();
  if (!frames.length || !bars.length) return out;
  // Frames arrive sorted by time; walk both lists once.
  let fi = 0;
  for (const bar of bars) {
    while (fi < frames.length && frames[fi].ts < bar.t) fi++;
    const perVenue = new Map<number, { n: number; total: Map<number, number>; bid: Map<number, number> }>();
    let j = fi;
    for (; j < frames.length && frames[j].ts < bar.tEnd; j++) {
      const f = frames[j];
      if (venueMask[f.venue] === false) continue;
      let acc = perVenue.get(f.venue);
      if (!acc) perVenue.set(f.venue, (acc = { n: 0, total: new Map(), bid: new Map() }));
      acc.n++;
      for (const [p, q] of f.bids) {
        const L = levelOf(p);
        acc.total.set(L, (acc.total.get(L) ?? 0) + q);
        acc.bid.set(L, (acc.bid.get(L) ?? 0) + q);
      }
      for (const [p, q] of f.asks) {
        const L = levelOf(p);
        acc.total.set(L, (acc.total.get(L) ?? 0) + q);
      }
    }
    fi = j;
    if (!perVenue.size) continue;
    const rows = new Map<number, number>();
    const bids = new Map<number, number>();
    let samples = 0;
    for (const acc of perVenue.values()) {
      samples += acc.n;
      for (const [L, q] of acc.total) rows.set(L, (rows.get(L) ?? 0) + q / acc.n);
      for (const [L, q] of acc.bid) bids.set(L, (bids.get(L) ?? 0) + q / acc.n);
    }
    out.set(bar.t, { t: bar.t, rows, bids, samples });
  }
  return out;
}

/** Quantity at the given share of all non-empty row values, for a percentile colour scale. */
export function restingQuantile(bars: Iterable<RestingBar>, share: number): number {
  const values: number[] = [];
  for (const b of bars) for (const q of b.rows.values()) if (q > 0) values.push(q);
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.max(0, Math.floor((values.length - 1) * share)))];
}
