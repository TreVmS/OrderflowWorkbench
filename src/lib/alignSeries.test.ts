import { describe, expect, it } from "vitest";
import { alignBandToBars, alignReadingToBars } from "@/lib/alignSeries";
import type { Bar } from "@/lib/api/types";

function bar(ts: string): Bar {
  return {
    symbol: "BTCUSDT",
    timeframe: "5m",
    ts_open: ts,
    open: 1,
    high: 1,
    low: 1,
    close: 1,
    volume: 1,
    turnover: 0,
  };
}

describe("alignReadingToBars holdThroughTf", () => {
  it("does not copy the last 5m RSI onto the forming exchange candle", () => {
    const bars = [
      bar("2026-08-17T20:50:00Z"),
      bar("2026-08-17T20:55:00Z"),
      bar("2026-08-17T21:00:00Z"),
    ];
    const points = [
      { ts_open: "2026-08-17T20:50:00Z", value: 52.01 },
      { ts_open: "2026-08-17T20:55:00Z", value: 52.16 },
    ];
    const aligned = alignReadingToBars(bars, points, {
      padToBars: true,
      holdThroughTf: "5m",
    });
    const valued = aligned.filter((p) => p.value != null);
    expect(valued.map((p) => p.value)).toEqual([52.01, 52.16]);
    expect(aligned[2]?.value).toBeUndefined();
  });

  it("holds a 15m sample across the 5m candles inside that bar only", () => {
    const bars = [
      bar("2026-08-17T20:45:00Z"),
      bar("2026-08-17T20:50:00Z"),
      bar("2026-08-17T20:55:00Z"),
      bar("2026-08-17T21:00:00Z"),
    ];
    const points = [{ ts_open: "2026-08-17T20:45:00Z", value: 48.5 }];
    const aligned = alignReadingToBars(bars, points, {
      padToBars: true,
      holdThroughTf: "15m",
    });
    expect(aligned.slice(0, 3).map((p) => p.value)).toEqual([48.5, 48.5, 48.5]);
    expect(aligned[3]?.value).toBeUndefined();
  });
});

describe("alignReadingToBars candle holes", () => {
  it("breaks forward-fill across a missing 5m open", () => {
    const bars = [bar("2026-08-10T00:00:00Z"), bar("2026-08-10T00:15:00Z")];
    const points = [
      { ts_open: "2026-08-10T00:00:00Z", value: 40 },
      { ts_open: "2026-08-10T00:15:00Z", value: 55 },
    ];
    const aligned = alignReadingToBars(bars, points, { padToBars: true, timeframe: "5m" });
    expect(aligned).toHaveLength(3);
    expect(aligned[0]?.value).toBe(40);
    expect(aligned[1]?.value).toBeUndefined();
    expect(aligned[2]?.value).toBe(55);
  });
});

describe("alignBandToBars candle holes", () => {
  it("emits whitespace instead of bridging the fill", () => {
    const bars = [
      { ...bar("2026-08-10T00:00:00Z"), open: 100, high: 101, low: 99, close: 100 },
      { ...bar("2026-08-10T00:15:00Z"), open: 100, high: 101, low: 99, close: 100 },
    ];
    const points = [
      { ts_open: "2026-08-10T00:00:00Z", payload: { lower: 98, upper: 102 } },
      { ts_open: "2026-08-10T00:15:00Z", payload: { lower: 98, upper: 102 } },
    ];
    const aligned = alignBandToBars(bars, points, { timeframe: "5m" });
    const holes = aligned.filter((p) => !("lower" in p));
    expect(holes.length).toBeGreaterThan(0);
    expect(aligned.some((p) => "lower" in p && p.lower === 98)).toBe(true);
  });
});
