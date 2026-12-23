/**
 * Market stress block and Condition index, as served by Feed /market/stress.
 * Totals use Feed's coverage estimate (docs/LIQUIDATION_COVERAGE.md); the same
 * from/to on /realtime/liquidations/coverage?symbol=ALL returns the same numbers.
 */

export type StressWindowName = "1h" | "4h" | "24h";

export type StressVenue = {
  observed_events: number;
  estimated_events: number;
  observed_notional: number;
  estimated_notional: number;
  coverage: number | null;
  method: "sampled_per_symbol_second" | "full_feed";
};

export type StressAsset = {
  symbol: string;
  observed_notional: number;
  estimated_notional: number;
  observed_events: number;
  estimated_events: number;
  coverage: number | null;
  long_share: number | null;
  share_of_total: number | null;
  venues: Record<string, number>;
  price_change_pct: number | null;
  oi_change_pct: number | null;
};

export type StressWindow = {
  range: { from: string; to: string };
  /** The open 5-minute bucket, not ranked. */
  live?: { from: string; to: string; observed_notional: number; estimated_notional: number; long_estimated_notional: number; short_estimated_notional: number };
  buckets: number;
  observed_events: number;
  estimated_events: number;
  observed_notional: number;
  estimated_notional: number;
  coverage: number | null;
  long_estimated_notional: number;
  short_estimated_notional: number;
  long_share: number | null;
  saturated_minutes: number;
  by_venue: Record<string, StressVenue>;
  percentile: number | null;
  percentile_sample: number;
  independent_windows: number;
  oi_usd: number | null;
  liq_to_oi_bp: number | null;
  turnover_usd: number | null;
  liq_to_turnover_pct: number | null;
  oi_change_pct: number | null;
  median_price_change_pct: number | null;
  btc_price_change_pct: number | null;
  bars_to: string | null;
  top: StressAsset[];
  age_secs: number;
};

export type ConditionComponent = {
  id: "liquidations" | "breadth" | "funding" | "positioning" | "liquidity";
  label: string;
  unit: string;
  explain: string;
  raw: number | null;
  percentile: number | null;
  weight: number;
};

export type ConditionBand = "calm" | "normal" | "elevated" | "stressed" | "extreme";

export type MarketCondition = {
  ts: string;
  value: number | null;
  band: ConditionBand | null;
  composite: number | null;
  components: ConditionComponent[];
  inputs: Record<string, number | null>;
  partial?: boolean;
  provisional?: boolean;
  history_buckets: number;
  history_start: string | null;
  min_history_buckets: number;
  method_version: number;
  method: string;
};

export type MarketStress = {
  as_of: string;
  computed_at: string;
  history_start: string;
  liquidations_start: string | null;
  venues: string[];
  windows: Record<StressWindowName, StressWindow>;
  condition: MarketCondition | null;
  method: string;
  limitations: string[];
  check: string;
  served_age_ms?: number | null;
};

export const STRESS_WINDOWS: StressWindowName[] = ["1h", "4h", "24h"];

/** How unusual a window is, from its percentile among earlier windows of the same length. */
export type StressLevel = "quiet" | "normal" | "elevated" | "high" | "extreme";

export function stressLevel(percentile: number | null | undefined): StressLevel | null {
  if (percentile == null || !Number.isFinite(percentile)) return null;
  if (percentile >= 99) return "extreme";
  if (percentile >= 95) return "high";
  if (percentile >= 80) return "elevated";
  if (percentile >= 30) return "normal";
  return "quiet";
}

/** Long and short shares in percent; null when the window has no sided notional. */
export function sideShares(w: Pick<StressWindow, "long_estimated_notional" | "short_estimated_notional">): { long: number; short: number } | null {
  const total = w.long_estimated_notional + w.short_estimated_notional;
  if (!(total > 0)) return null;
  const long = (w.long_estimated_notional / total) * 100;
  return { long, short: 100 - long };
}

/** Which side was hit harder, with a 60/40 dead band. */
export function dominantSide(w: Pick<StressWindow, "long_estimated_notional" | "short_estimated_notional">): "long" | "short" | "both" | null {
  const s = sideShares(w);
  if (!s) return null;
  if (s.long >= 60) return "long";
  if (s.short >= 60) return "short";
  return "both";
}

/** The window's correction factor: estimated over observed notional (≥ 1). */
export function correction(w: Pick<StressWindow, "observed_notional" | "estimated_notional">): number | null {
  return w.observed_notional > 0 ? w.estimated_notional / w.observed_notional : null;
}

/** Symbols of the most affected assets, for the Market selection. */
export function topSymbols(w: StressWindow | undefined, n = 10): string[] {
  return (w?.top ?? []).slice(0, n).map((a) => a.symbol);
}

export function conditionTone(band: ConditionBand | null | undefined): "bull" | "neutral" | "warn" | "bear" {
  switch (band) {
    case "calm":
      return "bull";
    case "elevated":
      return "warn";
    case "stressed":
    case "extreme":
      return "bear";
    default:
      return "neutral";
  }
}

/** A component's raw value in a short human unit. */
export function fmtComponentRaw(c: Pick<ConditionComponent, "id" | "raw">): string {
  const v = c.raw;
  if (v == null || !Number.isFinite(v)) return "—";
  switch (c.id) {
    case "liquidations":
      return `${v.toFixed(2)} bp`;
    case "breadth":
      return `${(v * 100).toFixed(0)}%`;
    case "funding":
      return `${(v * 100).toFixed(4)}%`;
    case "positioning":
      // Feed v1 reports the magnitude, not the sign of position growth.
      return `${(v * 100).toFixed(2)}%`;
    case "liquidity":
      return v.toFixed(4);
  }
}
