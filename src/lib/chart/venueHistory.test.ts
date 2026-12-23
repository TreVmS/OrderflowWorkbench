import { describe, expect, it } from "vitest";
import type { Bar, CandleCoverage } from "@/lib/api/types";
import { venueHistory, venueHistoryState } from "./venueHistory";

const start = Date.parse("2026-01-10T12:00:00Z");
const step = 300_000;
function row(slot: number, close = 100 + slot, state?: CandleCoverage["state"]): Omit<Bar, "symbol" | "timeframe"> {
  return {
    ts_open: new Date(start + step * slot).toISOString(), open: close, close, high: close + 1, low: close - 1,
    volume: 20, turnover: 2000,
    coverage: state ? { state, source: "venue", baseTimeframe: null, actualBaseBars: null, expectedBaseBars: null, method: null } : undefined,
  };
}
const model = (rows: ReturnType<typeof row>[]) => venueHistory(rows, "BTCUSDT", "5m");

describe("chart venue comparison history", () => {
  it("uses the same sorted observations for candles and close lines and breaks across missing slots", () => {
    const h = model([row(5), row(0), row(1), row(0, 108)]);
    expect(h).toMatchObject({ slots: 3, valid: 3, first: start, last: start + 5 * step });
    expect(h.candles.map(c => c.close ?? null)).toEqual(h.points.map(p => p.value));
    expect(h.points).toEqual([
      { at: start, value: 108 },
      { at: start + step, value: 101 },
      { at: start + 2 * step, value: null },
      { at: start + 5 * step, value: 105 },
    ]);
  });
  it("does not present forming, known-partial or invalid closes as historical prices", () => {
    const h = model([row(0), row(1, 120, "partial"), row(2, 122, "invalid"), row(3, 125, "forming")]);
    expect(h).toMatchObject({ valid: 1, slots: 4, last: start, forming: 1 });
    expect(h.points.map(p => p.value)).toEqual([100, null, null, null]);
  });
  it("keeps an unreported constituent count distinct from an unusable candle", () => {
    expect(model([row(0, 100, "unreported")])).toMatchObject({ valid: 1, last: start });
    expect(venueHistoryState(model([row(0, 100, "partial")]), false, false)).toBe("no-usable");
  });
  it("separates no history, forming only, waiting and failure", () => {
    expect(venueHistoryState(model([]), false, false)).toBe("empty");
    expect(venueHistoryState(model([]), true, false)).toBe("loading");
    expect(venueHistoryState(model([]), false, true)).toBe("failed");
    expect(venueHistoryState(model([row(0, 100, "forming")]), false, false)).toBe("forming-only");
  });
  it("keeps existing observations readable but marks a failed refresh", () => {
    expect(venueHistoryState(model([row(0)]), false, true)).toBe("cached");
    expect(venueHistoryState(model([row(0)]), false, false)).toBe("observed");
  });
});
