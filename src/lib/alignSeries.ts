import type { UTCTimestamp } from "@/lib/chart/nativeMath";
import { barOpenUnixSec, barTimeframeSec } from "@/lib/barTime";
import type { Bar } from "@/lib/api/types";
import { resolveBandPayload } from "@/offline/bandPayload";
import { chartTimeframeOf, chartTimelineBars, isHoleBar } from "@/lib/chart/chartBars";

export interface AlignablePoint {
  ts_open: string;
  value: number | null;
}

export interface BandPoint {
  ts_open: string;
  lower: number;
  upper: number;
}

export interface BandPayload {
  lower?: number;
  upper?: number;
}

/** True when values look like returns / residuals, not absolute prices. */
export function looksLikeReturnScale(
  values: number[],
  refPrice: number | null | undefined,
): boolean {
  if (values.length === 0) return false;
  const maxAbs = Math.max(...values.map((v) => Math.abs(v)));
  if (!(maxAbs > 0) || !Number.isFinite(maxAbs)) return false;
  if (refPrice != null && Number.isFinite(refPrice) && refPrice > 0) {
    // Absolute price near the bar ≈ same order as close.
    if (maxAbs > refPrice * 0.15) return false;
    // Tiny vs close → return / offset.
    if (maxAbs < refPrice * 0.08) return true;
  }
  // No price ref: returns are typically << 1 for crypto intrabar.
  return maxAbs < 0.25;
}

function toAbsolutePrice(value: number, close: number): number {
  if (!(close > 0) || !Number.isFinite(value)) return value;
  if (looksLikeReturnScale([value], close)) {
    return close * (1 + value);
  }
  return value;
}

export type AlignedReadingPoint =
  | { time: UTCTimestamp; value: number }
  | { time: UTCTimestamp; value?: undefined };

/**
 * Forward-fill indicator readings onto bar timestamps so ML series align
 * with live exchange candles on the chart. Uses unix-second keys so ISO
 * variants (`Z` vs `+00:00` vs `.000Z`) still match.
 *
 * When `padToBars` is true, emits one slot per candle (empty timeline slots before
 * the first metric value) so stacked panes share the same logical indices.
 *
 * `holdThroughTf`: hold a sample across finer chart candles until that
 * sample's own bar ends (15m metric on a 5m chart). Do not paint forming
 * exchange candles after the last computed sample — that flattens RSI.
 */
export function alignReadingToBars(
  bars: Bar[],
  points: AlignablePoint[],
  options?: {
    asPriceOverlay?: boolean;
    padToBars?: boolean;
    holdThroughTf?: string;
    timeframe?: string;
  },
): AlignedReadingPoint[] {
  const asPriceOverlay = options?.asPriceOverlay ?? false;
  const padToBars = options?.padToBars ?? false;
  const holdTfSec = options?.holdThroughTf
    ? barTimeframeSec(options.holdThroughTf)
    : 0;
  const orderedBars = chartTimelineBars(bars, options?.timeframe)
    .map((bar) => ({ bar, sec: barOpenUnixSec(bar.ts_open) }))
    .filter((b) => b.sec > 0);

  const orderedPoints = [...points]
    .filter((p) => p.value != null && Number.isFinite(p.value))
    .map((p) => ({ value: p.value as number, sec: barOpenUnixSec(p.ts_open) }))
    .filter((p) => p.sec > 0)
    .sort((a, b) => a.sec - b.sec);

  if (orderedBars.length === 0 || orderedPoints.length === 0) return [];

  const lastPointSec = orderedPoints[orderedPoints.length - 1].sec;
  const holdEnd = holdTfSec > 0 ? lastPointSec + holdTfSec : Number.POSITIVE_INFINITY;

  let pointIdx = 0;
  let lastValue: number | null = null;
  let started = false;
  const result: AlignedReadingPoint[] = [];

  for (const { bar, sec } of orderedBars) {
    while (pointIdx < orderedPoints.length && orderedPoints[pointIdx].sec <= sec) {
      lastValue = orderedPoints[pointIdx].value;
      pointIdx++;
    }
    if (isHoleBar(bar)) {
      lastValue = null;
      if (padToBars || started) result.push({ time: sec as UTCTimestamp });
      continue;
    }
    if (lastValue == null || sec >= holdEnd) {
      if (padToBars) result.push({ time: sec as UTCTimestamp });
      continue;
    }
    const close = bar.close;
    let value =
      asPriceOverlay && close != null && close > 0
        ? toAbsolutePrice(lastValue, close)
        : lastValue;
    // Drop overlay points that would smash candle Y-scale.
    if (
      asPriceOverlay &&
      close != null &&
      close > 0 &&
      (value < close * 0.5 || value > close * 1.5)
    ) {
      if (padToBars) result.push({ time: sec as UTCTimestamp });
      continue;
    }
    result.push({ time: sec as UTCTimestamp, value });
    started = true;
  }

  return result;
}

/** Clamp price-band extremes so broken payloads cannot crush candle Y-scale. */
export function clipBandToClose(
  lower: number,
  upper: number,
  close: number,
  maxRel = 0.25,
): { lower: number; upper: number } | null {
  if (!(close > 0) || !Number.isFinite(close)) return null;
  if (!Number.isFinite(lower) || !Number.isFinite(upper)) return null;
  const loBound = close * (1 - maxRel);
  const hiBound = close * (1 + maxRel);
  let lo = Math.min(lower, upper);
  let hi = Math.max(lower, upper);
  // Completely outside the local price neighborhood → drop (bad units / stale HTF).
  if (hi < loBound || lo > hiBound) return null;
  lo = Math.max(lo, loBound);
  hi = Math.min(hi, hiBound);
  if (!(hi > lo)) return null;
  return { lower: lo, upper: hi };
}

export type AlignedBandPoint =
  | { time: UTCTimestamp; lower: number; upper: number }
  | { time: UTCTimestamp };

/** Forward-fill conformal band {lower, upper} onto bar timestamps. */
export function alignBandToBars(
  bars: Bar[],
  points: Array<{ ts_open: string; payload: unknown | null }>,
  options?: { timeframe?: string },
): AlignedBandPoint[] {
  const orderedBars = chartTimelineBars(bars, options?.timeframe)
    .map((bar) => ({ bar, sec: barOpenUnixSec(bar.ts_open) }))
    .filter((b) => b.sec > 0);

  const orderedPoints = [...points]
    .map((p) => {
      const band = resolveBandPayload(p.payload);
      if (band == null) return null;
      if (!Number.isFinite(band.lower) || !Number.isFinite(band.upper)) return null;
      const sec = barOpenUnixSec(p.ts_open);
      if (sec <= 0) return null;
      return { sec, lower: Number(band.lower), upper: Number(band.upper) };
    })
    .filter((p): p is { sec: number; lower: number; upper: number } => p != null)
    .sort((a, b) => a.sec - b.sec);

  if (orderedBars.length === 0 || orderedPoints.length === 0) return [];

  const tf = chartTimeframeOf(bars, options?.timeframe);
  const maxGapSec = tf != null ? barTimeframeSec(tf) * 1.5 : null;

  let pointIdx = 0;
  let last: { lower: number; upper: number } | null = null;
  let prevSec: number | null = null;
  let started = false;
  const result: AlignedBandPoint[] = [];

  for (const { bar, sec } of orderedBars) {
    const hole =
      isHoleBar(bar) ||
      (maxGapSec != null && prevSec != null && sec - prevSec > maxGapSec);
    prevSec = sec;

    while (pointIdx < orderedPoints.length && orderedPoints[pointIdx].sec <= sec) {
      last = {
        lower: orderedPoints[pointIdx].lower,
        upper: orderedPoints[pointIdx].upper,
      };
      pointIdx++;
    }

    // Don't bridge band across candle holes — that draws the "torn teeth" look.
    if (hole) {
      last = null;
      if (started) result.push({ time: sec as UTCTimestamp });
      continue;
    }
    if (last == null) continue;

    let lower = last.lower;
    let upper = last.upper;
    const close = bar.close;
    if (close != null && close > 0 && looksLikeReturnScale([lower, upper], close)) {
      lower = close * (1 + lower);
      upper = close * (1 + upper);
    }
    if (close != null && close > 0) {
      const clipped = clipBandToClose(lower, upper, close);
      if (!clipped) {
        if (started) result.push({ time: sec as UTCTimestamp });
        continue;
      }
      lower = clipped.lower;
      upper = clipped.upper;
    } else if (upper < lower) {
      const tmp = lower;
      lower = upper;
      upper = tmp;
    }
    result.push({ time: sec as UTCTimestamp, lower, upper });
    started = true;
  }

  return result;
}
