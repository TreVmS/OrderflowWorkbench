import type { Bar } from "@/lib/api/types";
import { sortedUniqueBars } from "./chartBars";
import { validCandle, type NativePoint } from "./nativeMath";
import { nativeCandles } from "./nativeSeries";

/** The same read and the same validity rules feed both compare views.
 * Last trades and forming buckets are not historical candle closes. */
export function venueHistory(rows: readonly Omit<Bar, "symbol" | "timeframe">[], symbol: string, timeframe: string) {
  const slots = sortedUniqueBars(rows.map(bar => ({ ...bar, symbol, timeframe })));
  let forming = 0;
  const historical = slots.map(bar => {
    const state = bar.coverage?.state;
    if (state !== "forming" && state !== "partial" && state !== "invalid") return bar;
    if (state === "forming") forming++;
    return { ...bar, open: null, high: null, low: null, close: null, volume: null, turnover: null };
  });
  const candles = nativeCandles(historical, timeframe);
  let valid = 0, first: number | undefined, last: number | undefined;
  // Preserve explicit invalid rows and internal seams. The line breaks at
  // those points instead of drawing a price through a data outage.
  const points: NativePoint[] = candles.map(candle => {
    const observed = validCandle(candle);
    if (observed) {
      valid++;
      first ??= candle.at;
      last = candle.at;
    }
    return { at: candle.at, value: observed ? candle.close : null };
  });
  return { candles, points, valid, first, last, forming, slots: slots.length };
}

export function venueHistoryState(history: Pick<ReturnType<typeof venueHistory>, "valid" | "forming" | "slots">, loading: boolean, error: boolean) {
  if (error) return history.valid ? "cached" : "failed";
  if (loading && !history.valid) return "loading";
  if (history.valid) return "observed";
  if (!history.slots) return "empty";
  return history.forming === history.slots ? "forming-only" : "no-usable";
}
