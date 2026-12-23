import { readArcCandles } from "@/lib/api/candleContract";

export const OVERVIEW_HOUR = 3_600_000;
const DAY = OVERVIEW_HOUR * 24;
/** Publish the completed-hour view after Gold has had time to close the bucket. */
export const OVERVIEW_GOLD_GRACE = 5 * 60_000;
export const OVERVIEW_CACHE_AGE = 15 * 60_000;
export const OVERVIEW_BASELINE_DAYS = 30;
export const OVERVIEW_ALT_HOURS = 168;
export const OVERVIEW_BTC = "BTCUSDT";
export const OVERVIEW_ALTS = ["ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT"] as const;
const MIN_ALT_COVERAGE = 4;

export type OverviewIssue = "pending" | "source-unavailable" | "stale" | "missing-hours" | "baseline-incomplete" |
  "not-enough-pairs" | "turnover-universe-unverified" | "oi-and-mark-unmatched";
type Availability = { asOf: string | null; issue: OverviewIssue | null };
export type OverviewVolatility = Availability & {
  /** Realized 24-hour variation in % (not annualized); 24 hourly log returns. */
  value: number | null;
  percentile: number | null;
  observedHours: number;
  baselineDays: number;
};
type MoodPoint = { day: string; value: number | null };
export type OverviewBtcMood = Availability & {
  value: number | null;
  returnPct: number | null;
  returnPercentile: number | null;
  upsideShare: number | null;
  baselineDays: number;
  observedHours: number;
  days: MoodPoint[];
};
type AltPair = { symbol: typeof OVERVIEW_ALTS[number]; value: number | null; observedHours: number };
export type OverviewAltCorrelation = Availability & {
  value: number | null;
  covered: number;
  expected: number;
  pairs: AltPair[];
};
export type MarketOverviewAnalytics = {
  status: "ready" | "partial" | "pending" | "unavailable";
  source: "Feed Gold";
  computedAt: string | null;
  /** Server clock when the response left the local sidecar, independent of client clock skew. */
  servedAt: string | null;
  expectedThrough: string;
  btcVolatility: OverviewVolatility;
  btcMood: OverviewBtcMood;
  altCorrelation: OverviewAltCorrelation;
  volume24: { percentile: null; issue: "turnover-universe-unverified" };
  priceNeutralOi: { value: null; issue: "oi-and-mark-unmatched" };
};

type Source = { raw: unknown } | null;
export type OverviewSources = Partial<Record<typeof OVERVIEW_BTC | typeof OVERVIEW_ALTS[number], Source>>;
type HourClose = ReadonlyMap<number, number>;
const iso = (n: number) => new Date(n).toISOString();

export const latestOverviewClose = (now: number) =>
  Math.floor((now - OVERVIEW_GOLD_GRACE) / OVERVIEW_HOUR) * OVERVIEW_HOUR;

/** Strict closed Gold, not forward filled. Conflicting duplicate hours are excluded. */
function closedHours(source: Source | undefined, symbol: string, end: number): HourClose | null {
  if (!source || source.raw == null) return null;
  const raw = source.raw;
  if (!(Array.isArray(raw) || (typeof raw === "object" && "data" in raw && Array.isArray(raw.data)))) return null;
  const closes = new Map<number, number>(), conflicts = new Set<number>();
  try {
    for (const row of readArcCandles(raw, "1h", symbol, undefined, { end: end - OVERVIEW_HOUR })) {
      if (row.coverage?.state !== "full-count" || row.coverage.actualBaseBars !== 12 ||
          row.close == null || !Number.isFinite(row.close) || row.close <= 0) continue;
      const t = Date.parse(row.ts_open);
      if (conflicts.has(t)) continue;
      const prior = closes.get(t);
      if (prior !== undefined && prior !== row.close) {
        closes.delete(t);
        conflicts.add(t);
      } else {
        closes.set(t, row.close);
      }
    }
  } catch {
    // A different instrument/interval is a failed source, not another chart's history.
    return null;
  }
  return closes;
}

function returns(ends: HourClose, through: number, hours: number) {
  const observations: { at: number; value: number }[] = [];
  for (let at = through - hours * OVERVIEW_HOUR; at < through; at += OVERVIEW_HOUR) {
    const close = ends.get(at), prev = ends.get(at - OVERVIEW_HOUR);
    if (close != null && prev != null) observations.push({ at, value: Math.log(close) - Math.log(prev) });
  }
  return observations;
}

function dailyStats(ends: HourClose, through: number) {
  const rows = returns(ends, through, 24);
  if (rows.length !== 24) return { observedHours: rows.length, value: null };
  let signed = 0, total = 0, positive = 0;
  for (const { value } of rows) {
    const sq = value * value;
    signed += value;
    total += sq;
    if (value > 0) positive += sq;
  }
  return {
    observedHours: rows.length,
    value: { returnPct: signed * 100, rv: Math.sqrt(total) * 100,
      upsideShare: total > 0 ? 100 * positive / total : 50, flat: total === 0 },
  };
}

/** Midrank (ties count half); reference contains only previous observations. */
export function previousPercentile(value: number, reference: readonly number[]): number | null {
  if (!Number.isFinite(value) || !reference.length || reference.some(n => !Number.isFinite(n))) return null;
  return reference.reduce((sum, n) => sum + (n < value ? 1 : n === value ? .5 : 0), 0) * 100 / reference.length;
}

function calibratedDay(closes: HourClose, through: number) {
  const day = dailyStats(closes, through);
  const prior: NonNullable<typeof day.value>[] = [];
  for (let offset = 1; offset <= OVERVIEW_BASELINE_DAYS; offset++) {
    const { value } = dailyStats(closes, through - offset * DAY);
    if (value) prior.push(value);
  }
  const enough = prior.length === OVERVIEW_BASELINE_DAYS;
  const r = day.value && enough ? previousPercentile(day.value.returnPct, prior.map(x => x.returnPct)) : null;
  const v = day.value && enough ? previousPercentile(day.value.rv, prior.map(x => x.rv)) : null;
  return { ...day, baselineDays: prior.length, returnPercentile: r, volatilityPercentile: v,
    mood: r === null || day.value === null ? null : day.value.flat ? 50 : (r + day.value.upsideShare) / 2 };
}

function pearson(lhs: readonly number[], rhs: readonly number[]): number | null {
  if (lhs.length < 2 || lhs.length !== rhs.length) return null;
  const n = lhs.length;
  const ml = lhs.reduce((a,b)=>a+b,0)/n, mr = rhs.reduce((a,b)=>a+b,0)/n;
  let vl = 0, vr = 0, cov = 0;
  for (let i = 0; i < n; i++) {
    const l = lhs[i] - ml, r = rhs[i] - mr;
    vl += l*l; vr += r*r; cov += l*r;
  }
  const denom = Math.sqrt(vl*vr);
  return denom > 0 ? Math.max(-1,Math.min(1,cov/denom)) : null;
}

function sourceIssue(closes: HourClose | null, end: number): OverviewIssue | null {
  if (closes === null) return "source-unavailable";
  if (!closes.size) return "missing-hours";
  if (!closes.has(end - OVERVIEW_HOUR)) return "stale";
  return null;
}

export function emptyMarketOverviewAnalytics(issue: "pending" | "stale" | "source-unavailable", end: number): MarketOverviewAnalytics {
  return {
    status: issue === "pending" ? "pending" : "unavailable",
    source: "Feed Gold",
    computedAt: null,
    servedAt: null,
    expectedThrough: iso(end),
    btcVolatility: { value: null, percentile: null, asOf: null, issue, observedHours: 0, baselineDays: 0 },
    btcMood: { value: null, returnPct: null, returnPercentile: null, upsideShare: null, asOf: null,
      issue, observedHours: 0, baselineDays: 0, days: [] },
    altCorrelation: { value: null, asOf: null, issue, covered: 0, expected: OVERVIEW_ALTS.length, pairs: [] },
    // Gold turnover does not expose the identical contributing venues for each
    // hour/day; Gold OI is not an aligned per-venue contract+mark history.
    volume24: { percentile: null, issue: "turnover-universe-unverified" },
    priceNeutralOi: { value: null, issue: "oi-and-mark-unmatched" },
  };
}

export function deriveMarketOverviewAnalytics(sources: OverviewSources, end: number, now: number): MarketOverviewAnalytics {
  const result = { ...emptyMarketOverviewAnalytics("source-unavailable", end), computedAt: iso(now) };
  const btc = closedHours(sources.BTCUSDT, OVERVIEW_BTC, end);
  const btcIssue = sourceIssue(btc, end);
  if (!btc) return result;

  const today = calibratedDay(btc, end);
  const asOf = today.value ? iso(end) : btc.size ? iso(Math.max(...btc.keys()) + OVERVIEW_HOUR) : null;
  const currentIssue = btcIssue ?? (today.value === null ? "missing-hours" : today.baselineDays < OVERVIEW_BASELINE_DAYS ? "baseline-incomplete" : null);
  const lastDayEnd = Math.floor(end / DAY) * DAY;
  const days = Array.from({ length: 7 }, (_, i) => {
    const through = lastDayEnd - (6-i)*DAY;
    return { day: iso(through-DAY).slice(0,10), value: calibratedDay(btc, through).mood };
  });
  result.btcVolatility = {
    value: today.value?.rv ?? null, percentile: today.volatilityPercentile, asOf, issue: currentIssue,
    observedHours: today.observedHours, baselineDays: today.baselineDays,
  };
  result.btcMood = {
    value: today.mood, returnPct: today.value?.returnPct ?? null, returnPercentile: today.returnPercentile,
    upsideShare: today.value?.upsideShare ?? null, asOf, issue: currentIssue,
    observedHours: today.observedHours, baselineDays: today.baselineDays, days,
  };

  const lhs = returns(btc, end, OVERVIEW_ALT_HOURS);
  let failedSources = 0;
  const pairs = OVERVIEW_ALTS.map(symbol => {
    const other = closedHours(sources[symbol], symbol, end);
    if (!other) { if (sources[symbol] === null) failedSources++; return { symbol, value: null, observedHours: 0 }; }
    const matches = new Map(returns(other, end, OVERVIEW_ALT_HOURS).map(x => [x.at, x.value]));
    const aligned = lhs.filter(x => matches.has(x.at));
    return { symbol, observedHours: aligned.length, value: aligned.length === OVERVIEW_ALT_HOURS
      ? pearson(aligned.map(x=>x.value), aligned.map(x=>matches.get(x.at)!)) : null };
  });
  const covered = pairs.flatMap(x=>x.value===null ? [] : [x.value]).sort((a,b)=>a-b);
  const m = Math.floor(covered.length/2);
  const median = covered.length < MIN_ALT_COVERAGE ? null
    : covered.length%2 ? covered[m] : (covered[m-1]+covered[m])/2;
  result.altCorrelation = { value: median, asOf: median === null ? asOf : iso(end),
    issue: btcIssue ?? (median === null ? failedSources > 0 ? "source-unavailable" : "not-enough-pairs" : null), covered: covered.length, expected: OVERVIEW_ALTS.length, pairs };
  result.status = result.btcMood.value !== null && median !== null ? "ready"
    : result.btcVolatility.value !== null || btc.size ? "partial" : "unavailable";
  return result;
}

/** A repeated cache read does not make a past completed hour current. */
export function activeMarketOverviewAnalytics(value: MarketOverviewAnalytics | null | undefined, now: number) {
  if (!value) return value;
  const end = latestOverviewClose(now);
  const saved = value.computedAt === null ? null : Date.parse(value.computedAt);
  if (value.expectedThrough === iso(end) && (saved === null || (Number.isFinite(saved) && now - saved <= OVERVIEW_CACHE_AGE && saved <= now)))
    return value;
  const stale = emptyMarketOverviewAnalytics("stale", end);
  return {
    ...stale, computedAt: value.computedAt, servedAt: value.servedAt,
    btcVolatility: { ...stale.btcVolatility, asOf: value.btcVolatility.asOf, observedHours: value.btcVolatility.observedHours, baselineDays: value.btcVolatility.baselineDays },
    btcMood: { ...stale.btcMood, asOf: value.btcMood.asOf, observedHours: value.btcMood.observedHours, baselineDays: value.btcMood.baselineDays },
    altCorrelation: { ...stale.altCorrelation, asOf: value.altCorrelation.asOf, covered: value.altCorrelation.covered },
  };
}
