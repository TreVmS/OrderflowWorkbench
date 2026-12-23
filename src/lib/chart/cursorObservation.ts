import {lowerBound, validCandle, type NativeCandle, type NativePoint} from "./nativeMath";

import {timeframeMs} from "./liveCandles";

export type CursorCadence = number | "calendar-month" | null;
/** This only describes hit-testing; it enables no new timeframe or data source. */
export function cursorCadence(tf:string | undefined):CursorCadence {
  return tf === "1M" ? "calendar-month" : tf ? timeframeMs(tf.replace(/[HDW]$/, c=>c.toLowerCase())) : null;
}

export type ChartTarget = { at: number; hit: boolean };
type Trace = { id: string; name: string; color: string; ts: number[]; points: NativePoint[] };

/** The x coordinate is a sample centre, not the start of a candle-shaped hitbox.
 * A known interval permits at most half a bar of snapping; for irregular points
 * there is only a small visual hit area. Neither
 * numerical tolerance nor pixel snapping can turn an outage into a price.
 * For irregular series cap the hit area at 12h. An explicitly monthly chart
 * allows 5px, capped at half the *shortest* month (14d); it does not assume a
 * fixed 30-day bucket or create an unavailable monthly row. */
export function chartTarget(times: number[], at: number, interval: CursorCadence, msPerPixel: number): ChartTarget | null {
  if (!times.length || !Number.isFinite(at)) return null;
  const next = lowerBound(times, at);
  const left = next > 0 ? times[next - 1] : undefined;
  const right = times[next];
  const near = right === undefined || (left !== undefined && at - left < right - at) ? left! : right;
  const step = typeof interval === "number" && Number.isFinite(interval) && interval > 0 ? interval : null;
  const tolerance = step !== null ? step / 2 : Math.min(interval === "calendar-month" ? 14 * 86_400_000 : 12 * 3_600_000, Math.max(0, Number.isFinite(msPerPixel) ? msPerPixel : 0) * 5);
  if (Math.abs(near - at) <= tolerance) return {at:near, hit:true};
  // Timestamp of the cursor, not an observation. Don't attribute any sample to it.
  return {at:Math.round(at), hit:false};
}

/** One displayed timestamp for all columns. In particular, null never means
 * "show me the last known value of that indicator." Uses sorted time indexes. */
export function chartObservation(target: ChartTarget | null, times: number[], candleTimes: number[], candles: NativeCandle[], traces: Trace[]) {
  // Prefer the last real candle, not a later forecast overlay or explicit null seam.
  // On a pure trace chart, use the last actual reading, but keep all columns on its timestamp.
  let at = target?.at ?? null;
  if (target === null) {
    at = candles.findLast(validCandle)?.at ?? null;
    if (at === null) {
      for (const r of traces) {
        const last = r.points.findLast(p => p.value !== null && Number.isFinite(p.value));
        if (last && (at === null || last.at > at)) at=last.at;
      }
      at ??= times.at(-1) ?? null;
    }
  }
  const exact = at !== null && (!target || target.hit);
  const ci = exact ? lowerBound(candleTimes, at!) : -1;
  const source = ci !== -1 && candleTimes[ci] === at ? candles[ci] : undefined;
  const candle = source && validCandle(source) ? source : null;
  const readings = traces.map(trace => {
    const n = exact ? lowerBound(trace.ts, at!) : -1;
    const value = n !== -1 && trace.ts[n] === at ? trace.points[n]?.value : null;
    return {id:trace.id, name:trace.name, color:trace.color, value:typeof value === "number" && Number.isFinite(value) ? value : null};
  });
  const hasValue = !!candle || readings.some(v => v.value !== null);
  const outside = !!target && !target.hit && !!times.length && (target.at < times[0] || target.at > times[times.length-1]);
  return {at, candle, readings, hasValue, outside, hasCandles:candleTimes.length > 0, cursor:target !== null};
}
