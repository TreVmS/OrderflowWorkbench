import type { UTCTimestamp } from "@/lib/chart/nativeMath";
import type { Bar } from "@/lib/api/types";
import { barsMissingBetween } from "@/lib/barContinuity";
import { barOpenIso, barOpenUnixSec, barTimeframeSec } from "@/lib/barTime";

export type CandleSeriesPoint =
  | { time: UTCTimestamp; open: number; high: number; low: number; close: number }
  | { time: UTCTimestamp };

export function isHoleBar(bar: Pick<Bar, "open" | "close">): boolean {
  return !(bar.open != null && Number.isFinite(bar.open) && bar.open > 0 && bar.close != null && Number.isFinite(bar.close) && bar.close > 0);
}

export function chartTimeframeOf(bars: Pick<Bar, "timeframe">[], explicit?: string): string | null {
  if (explicit && explicit.length > 0) return explicit;
  for (const b of bars) {
    if (b.timeframe) return b.timeframe;
  }
  return null;
}

/** Last-write wins on unix-sec open. */
export function sortedUniqueBars(bars: Bar[]): Bar[] {
  const byTime = new Map<number, Bar>();
  for (const b of bars) {
    const sec = barOpenUnixSec(b.ts_open);
    if (sec <= 0) continue;
    byTime.set(sec, b);
  }
  return [...byTime.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, bar]) => bar);
}

/**
 * Null OHLC on an isolated teleport (one bar far from neighbors).
 * Two+ bars at the new level stay — that is a real gap, not a glitch.
 */
export function nullIsolatedTeleports(bars: Bar[]): Bar[] {
  if (bars.length === 0) return bars;
  const out: Bar[] = [];
  let lastRealClose: number | null = null;
  for (let i = 0; i < bars.length; i++) {
    const cur = bars[i]!;
    if (isHoleBar(cur)) {
      out.push(cur);
      continue;
    }
    const prevClose = lastRealClose;
    const mid = (cur.open! + cur.close!) / 2;
    if (prevClose != null && prevClose > 0) {
      const jump = mid < prevClose * 0.55 || mid > prevClose * 1.45;
      if (jump) {
        const next = bars[i + 1];
        const nextMid =
          next != null && !isHoleBar(next) ? (next.open! + next.close!) / 2 : null;
        const nextAtNewLevel =
          nextMid != null && nextMid >= mid * 0.55 && nextMid <= mid * 1.45;
        if (!nextAtNewLevel) {
          out.push({
            ...cur,
            open: null,
            high: null,
            low: null,
            close: null,
          });
          continue;
        }
      }
    }
    out.push(cur);
    lastRealClose = cur.close!;
  }
  return out;
}

/**
 * Insert a single null-OHLC seam per hole so overlays can break without
 * stretching a multi-bar outage into a wide empty region.
 */
export function expandInternalBarHoles(bars: Bar[], timeframe: string): Bar[] {
  if (bars.length < 2) return bars;
  const tf = barTimeframeSec(timeframe);
  if (!(tf > 0)) return bars;

  const out: Bar[] = [bars[0]!];
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1]!;
    const cur = bars[i]!;
    const prevSec = barOpenUnixSec(prev.ts_open);
    const curSec = barOpenUnixSec(cur.ts_open);
    const missing = barsMissingBetween(prevSec, curSec, timeframe);
    if (missing > 0 && !isHoleBar(prev)) {
      out.push({
        symbol: cur.symbol || prev.symbol,
        timeframe,
        ts_open: barOpenIso(prevSec + tf),
        open: null,
        high: null,
        low: null,
        close: null,
        volume: null,
        turnover: null,
      });
    }
    out.push(cur);
  }
  return out;
}

/** Timeline used by candles and padToBars overlays — same slots, same indices. */
export function chartTimelineBars(bars: Bar[], timeframe?: string): Bar[] {
  const unique = sortedUniqueBars(bars);
  const tf = chartTimeframeOf(unique, timeframe);
  if (!tf) return unique;
  return expandInternalBarHoles(unique, tf);
}

function ohlcPoint(bar: Bar, time: UTCTimestamp): CandleSeriesPoint | null {
  const open = bar.open;
  const close = bar.close;
  if (isHoleBar(bar) || open == null || close == null || (bar.high != null && !Number.isFinite(bar.high)) || (bar.low != null && !Number.isFinite(bar.low))) return null;
  let high = bar.high != null && bar.high > 0 ? bar.high : Math.max(open, close);
  let low = bar.low != null && bar.low > 0 ? bar.low : Math.min(open, close);
  if (high < low) {
    const tmp = high;
    high = low;
    low = tmp;
  }
  return {
    time,
    open,
    high: Math.max(high, open, close),
    low: Math.min(low, open, close),
    close,
  };
}

export function isCandleBody(point: CandleSeriesPoint): point is {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
} {
  return "open" in point && point.open != null;
}

/** Deduplicate/order source bars once, then prepare both candles and other chart series. */
export function prepareChartBars(bars: Bar[], timeframe?: string): {
  ordered: Bar[];
  candles: CandleSeriesPoint[];
} {
  const ordered = sortedUniqueBars(bars);
  const tf = chartTimeframeOf(ordered, timeframe);
  const timeline = tf
    ? expandInternalBarHoles(nullIsolatedTeleports(ordered), tf)
    : nullIsolatedTeleports(ordered);
  const candles: CandleSeriesPoint[] = [];
  for (const bar of timeline) {
    const time = barOpenUnixSec(bar.ts_open) as UTCTimestamp;
    if (time <= 0) continue;
    const body = ohlcPoint(bar, time);
    candles.push(body ?? { time });
  }
  return { ordered, candles };
}

/** Candles + empty timeline slots for holes / isolated teleports. */
export function toCandleSeriesData(bars: Bar[], timeframe?: string): CandleSeriesPoint[] {
  return prepareChartBars(bars, timeframe).candles;
}

export function candlePointKey(point: CandleSeriesPoint): string {
  if (!isCandleBody(point)) return `${point.time}|`;
  return `${point.time}|${point.open}|${point.high}|${point.low}|${point.close}`;
}

/** Volume points accepted by Workbench charts. */
export type VolumeSeriesPoint = { time: UTCTimestamp; value: number; color: string };

/** True when earlier volume is unchanged and only the current bar may be updated. */
export function onlyTipVolumeChanged(
  prev: VolumeSeriesPoint[],
  next: VolumeSeriesPoint[],
): boolean {
  if (prev.length === 0 || prev.length !== next.length) return false;
  if (prev[0]!.time !== next[0]!.time || prev[prev.length - 1]!.time !== next[next.length - 1]!.time) return false;
  for (let i = 0; i < next.length - 1; i++) {
    const a = prev[i]!;
    const b = next[i]!;
    if (a.time !== b.time || a.value !== b.value || a.color !== b.color) return false;
  }
  return true;
}

/** True when only the last slot changed (safe for series.update). */
export function onlyTipOhlcChanged(
  prev: CandleSeriesPoint[],
  next: CandleSeriesPoint[],
): boolean {
  if (prev.length === 0 || prev.length !== next.length) return false;
  if (prev[0]!.time !== next[0]!.time) return false;
  if (prev[prev.length - 1]!.time !== next[next.length - 1]!.time) return false;
  for (let i = 0; i < next.length - 1; i++) {
    if (candlePointKey(prev[i]!) !== candlePointKey(next[i]!)) return false;
  }
  return true;
}
