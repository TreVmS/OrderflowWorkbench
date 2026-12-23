import type { LiquidationMap } from "./map";

/**
 * Registered liquidations (exchange prints) kept apart from the model's estimated zones.
 * Pure display aggregation: no model math, only sums of what the exchanges reported.
 */
export type PrintSide = "long" | "short" | "unknown";
export type MapPrintKind = "reports" | "cells";
export const mapPrintKind=(map:Pick<LiquidationMap,"events">):MapPrintKind=>Array.isArray(map.events)?"reports":"cells";
export type Print = { timestamp: number; price: number; notional: number; side: PrintSide; exchange: string; reportedPrice?:number; reference?:string };
export type PrintSummary = {
  count: number;
  total: number;
  bySide: Record<PrintSide, number>;
  byVenue: { exchange: string; count: number; total: number }[];
  largest: Print[];
  /** Venues whose public feed shows at most one liquidation per symbol per second. */
  sampledVenues: string[];
};
/** Binance and OKX publish at most one liquidation per symbol per second (Feed docs/LIQUIDATION_COVERAGE.md). */
export const SAMPLED_VENUES = new Set(["binance", "okx"]);

const sideOf = (s: string | undefined): PrintSide => (s === "long" ? "long" : s === "short" ? "short" : "unknown");

/**
 * Individual prints in the map window. Uses `events` when the API sends them; otherwise
 * falls back to the per-cell `real_*` tiles (one pseudo print per non-empty cell).
 */
export function mapPrints(map: LiquidationMap): Print[] {
  const c=map.source_coverage;
  // A contradictory or different-contract coverage envelope cannot suppress
  // otherwise valid observed reports. The map's own known window is the fallback.
  const sourceWindow=c&&c.symbol===map.symbol&&[c.start_exclusive,c.end_inclusive].every(Number.isSafeInteger)
    &&c.start_exclusive>=0&&c.end_inclusive>c.start_exclusive?c:null;
  const from=sourceWindow?sourceWindow.start_exclusive+1:map.timestamps[0];
  const to=sourceWindow?.end_inclusive??map.as_of+map.interval_ms;
  if(Array.isArray(map.events)){
    return map.events
      .filter((e) => e.timestamp >= from && e.timestamp <= to && e.price > 0 && e.quantity > 0)
      .map((e) => ({ timestamp: e.timestamp, price: e.price, reportedPrice:e.reported_price, reference:e.reference_kind, notional: (e.reported_price>0?e.reported_price:e.price) * e.quantity, side: sideOf(e.position_side), exchange: e.exchange }));
  }
  const [rows, bins] = map.shape, out: Print[] = [];
  const layers: [string, PrintSide][] = [["real_long", "long"], ["real_short", "short"], ["real_unknown", "unknown"]];
  for (let r = 0; r < rows; r++) {
    for (let b = 0; b < bins; b++) {
      for (const [key, side] of layers) {
        const v = map.tiles[key]?.[r * bins + b] ?? 0;
        if (v > 0) out.push({ timestamp: map.timestamps[r], price: (map.price_edges[b] + map.price_edges[b + 1]) / 2, notional: v, side, exchange: "" });
      }
    }
  }
  return out;
}

export function summarizePrints(prints: Print[], largest = 5): PrintSummary {
  const bySide: Record<PrintSide, number> = { long: 0, short: 0, unknown: 0 };
  const venues = new Map<string, { exchange: string; count: number; total: number }>();
  let total = 0;
  for (const p of prints) {
    bySide[p.side] += p.notional; total += p.notional;
    if (p.exchange) { const v = venues.get(p.exchange) ?? { exchange: p.exchange, count: 0, total: 0 }; v.count++; v.total += p.notional; venues.set(p.exchange, v); }
  }
  const byVenue = [...venues.values()].sort((a, b) => b.total - a.total);
  return {
    count: prints.length, total, bySide, byVenue,
    largest: [...prints].sort((a, b) => b.notional - a.notional).slice(0, largest),
    sampledVenues: byVenue.map((v) => v.exchange).filter((e) => SAMPLED_VENUES.has(e)),
  };
}

/** Registered notional per price bin of the map, summed over the whole window. */
export function printsByBin(map: LiquidationMap, prints: Print[]): { long: Float64Array; short: Float64Array; unknown: Float64Array } {
  const bins = map.shape[1], edges = map.price_edges;
  const out = { long: new Float64Array(bins), short: new Float64Array(bins), unknown: new Float64Array(bins) };
  for (const p of prints) {
    let lo = 0, hi = edges.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (edges[mid] <= p.price) lo = mid + 1; else hi = mid; }
    const i = lo - 1;
    if (i >= 0 && i < bins) out[p.side][i] += p.notional;
  }
  return out;
}

export const PRINT_COLORS: Record<PrintSide, string> = { long: "#ff5c7a", short: "#3fd0ff", unknown: "#e8d48a" };

/** Size scale for markers: the 99.5th percentile, so one outlier does not shrink every other print. */
export function printReference(prints: Print[]): number {
  const sizes = prints.map((p) => p.notional).sort((a, b) => a - b);
  return sizes[Math.floor((sizes.length - 1) * .995)] || 1;
}
/**
 * Marker radius by notional: area is proportional to size (radius ~ sqrt), from a 1.5 px dot to a 7 px cap,
 * so a big print is visibly bigger without covering the candles around it.
 */
export const PRINT_RADIUS = { min: 1.5, max: 7 } as const;
export function printRadius(notional: number, reference: number): number {
  if (!(notional > 0) || !(reference > 0)) return PRINT_RADIUS.min;
  return Math.max(PRINT_RADIUS.min, Math.min(PRINT_RADIUS.max, PRINT_RADIUS.max * Math.sqrt(notional / reference)));
}
