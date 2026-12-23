/** A forced close on the chart. side −1: longs were liquidated, +1: shorts (same sign as the footprint feed). */
export type ChartLiquidation = { ts: number; price: number; usd: number; side: 1 | -1; exchange?: string };
export type LiquidationBar = { at: number; long: number; short: number };
export type RawLiquidation = { ts: string; price: number; quantity: number; side: string; exchange: string };

const MAX_KEPT = 60_000;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Same side rule as the live hub: Bybit reports the position side, Binance the closing order's side. */
export function closingSide(exchange: string, side: string): 1 | -1 {
  const sell = side.toLowerCase() === "sell";
  return (exchange === "bybit" ? !sell : sell) ? -1 : 1;
}

export function fromRaw(rows: RawLiquidation[]): ChartLiquidation[] {
  const out: ChartLiquidation[] = [];
  for (const r of rows) {
    const ts = Date.parse(r.ts);
    if (!Number.isFinite(ts) || !finite(r.price) || !finite(r.quantity) || r.price <= 0 || r.quantity <= 0) continue;
    out.push({ ts, price: r.price, usd: r.price * r.quantity, side: closingSide(r.exchange, r.side), exchange: r.exchange.toLowerCase() });
  }
  return out;
}

/** Sorted union without duplicates (a row that arrives by history and by the live feed counts once). */
export function mergeLiquidations(a: ChartLiquidation[], b: ChartLiquidation[]): ChartLiquidation[] {
  const seen = new Set<string>();
  const out: ChartLiquidation[] = [];
  for (const l of [...a, ...b]) {
    const key = `${l.ts}|${l.price}|${l.usd}|${l.side}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(l);
  }
  out.sort((x, y) => x.ts - y.ts);
  return out.length > MAX_KEPT ? out.slice(out.length - MAX_KEPT) : out;
}

/** USD liquidated per bar, longs and shorts apart. `intervalMs` is the bar length. */
export function sumByBar(list: ChartLiquidation[], intervalMs: number): LiquidationBar[] {
  if (!(intervalMs > 0)) return [];
  const bars = new Map<number, LiquidationBar>();
  for (const l of list) {
    const at = Math.floor(l.ts / intervalMs) * intervalMs;
    let bar = bars.get(at);
    if (!bar) bars.set(at, (bar = { at, long: 0, short: 0 }));
    if (l.side === -1) bar.long += l.usd;
    else bar.short += l.usd;
  }
  return [...bars.values()].sort((a, b) => a.at - b.at);
}

/** What the fetched window covers. Bars outside [from, to] have no data, which is not the same as zero. */
export type LiquidationCoverage = { from: number; to: number; complete: boolean };
export type PaneBar = { at: number; long: number | null; short: number | null };

/**
 * One entry per chart bar. A bar the window does not cover gets `null` on both sides (drawn as nothing);
 * a covered bar with no registered liquidation gets 0, because the feed was listening and saw none.
 */
export function paneBars(list: ChartLiquidation[], barTimes: number[], intervalMs: number, coverage: LiquidationCoverage | null): PaneBar[] {
  if (!(intervalMs > 0)) return [];
  const sums = new Map(sumByBar(list, intervalMs).map((b) => [b.at, b]));
  return barTimes.map((at) => {
    // The bar still forming ends after "now", yet everything up to now is in: it counts when the read was complete.
    const covered = coverage != null && at >= coverage.from && (coverage.complete ? at < coverage.to : at + intervalMs <= coverage.to + 1);
    if (!covered) return { at, long: null, short: null };
    const hit = sums.get(at);
    return { at, long: hit?.long ?? 0, short: hit?.short ?? 0 };
  });
}

export type CoverageNotice = "none" | "empty" | "venue-empty" | "starts-late" | "ends-early" | "error";

/** The one thing worth telling the reader about this data: the first that applies, or "none". */
export function coverageNotice(opts: {
  error: boolean;
  coverage: LiquidationCoverage | null;
  eventCount: number;
  venue: string;
  firstBar: number | null;
  lastBar: number | null;
}): CoverageNotice {
  const { error, coverage, eventCount, venue, firstBar, lastBar } = opts;
  if (error && !coverage) return "error";
  if (!coverage) return "none";
  if (eventCount === 0) return venue ? "venue-empty" : "empty";
  if (!coverage.complete && lastBar != null && coverage.to < lastBar) return "ends-early";
  if (firstBar != null && coverage.from > firstBar) return "starts-late";
  return error ? "error" : "none";
}
