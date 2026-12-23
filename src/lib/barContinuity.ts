import type { Bar } from "@/lib/api/types";
import { barOpenUnixSec, barTimeframeSec } from "@/lib/barTime";

/** How many bars are missing between `fromSec` and `toSec` (exclusive of endpoints). */
export function barsMissingBetween(fromSec: number, toSec: number, timeframe: string): number {
  const tf = barTimeframeSec(timeframe);
  if (!(tf > 0) || !(toSec > fromSec)) return 0;
  return Math.max(0, Math.round((toSec - fromSec) / tf) - 1);
}

/** Bars needed to cover from last local open through the current bucket (inclusive tip). */
export function trailingMissingBars(
  bars: Pick<Bar, "ts_open">[],
  timeframe: string,
  nowMs = Date.now(),
): number {
  if (bars.length === 0) return 0;
  const tf = barTimeframeSec(timeframe);
  const lastSec = barOpenUnixSec(bars[bars.length - 1]!.ts_open);
  if (!(lastSec > 0) || !(tf > 0)) return 0;
  const nowBucket = Math.floor(nowMs / 1000 / tf) * tf;
  if (nowBucket <= lastSec) return 0;
  return Math.round((nowBucket - lastSec) / tf);
}

/**
 * Rightmost internal time gap (scan from live edge).
 * Returns missing bar count and the unix-sec open of the bar after the gap
 * (use as `end` ms for a history fetch that fills into the hole).
 */
export function rightmostInternalGap(
  bars: Pick<Bar, "ts_open">[],
  timeframe: string,
  scanBars = 400,
): { missing: number; endSec: number } | null {
  if (bars.length < 2) return null;
  const tf = barTimeframeSec(timeframe);
  if (!(tf > 0)) return null;
  const start = Math.max(1, bars.length - Math.max(2, scanBars));
  for (let i = bars.length - 1; i >= start; i--) {
    const right = barOpenUnixSec(bars[i]!.ts_open);
    const left = barOpenUnixSec(bars[i - 1]!.ts_open);
    if (!(right > 0) || !(left > 0)) continue;
    const missing = barsMissingBetween(left, right, timeframe);
    if (missing > 0) return { missing, endSec: right };
  }
  return null;
}

/** True when `next` only updates the tip or appends after `prev` (no middle insert/delete). */
export function isTipAppendOrUpdate(
  prev: { count: number; firstTime: number; lastTime: number },
  next: { time: number }[],
): boolean {
  if (prev.count === 0 || next.length === 0) return false;
  if (next[0]!.time !== prev.firstTime) return false;
  if (next[next.length - 1]!.time < prev.lastTime) return false;
  let atOrBefore = 0;
  for (const c of next) {
    if (c.time <= prev.lastTime) atOrBefore += 1;
    else break;
  }
  return atOrBefore === prev.count;
}

/** Count of bars strictly older than the previous first timestamp. */
export function prependedBarCount(
  prevFirstTime: number,
  next: { time: number }[],
): number {
  let n = 0;
  for (const c of next) {
    if (c.time < prevFirstTime) n += 1;
    else break;
  }
  return n;
}
