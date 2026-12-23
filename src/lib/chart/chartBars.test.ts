import { describe, expect, it } from "vitest";
import type { UTCTimestamp } from "@/lib/chart/nativeMath";
import type { Bar } from "@/lib/api/types";
import {
  expandInternalBarHoles,
  isHoleBar,
  nullIsolatedTeleports,
  onlyTipOhlcChanged,
  onlyTipVolumeChanged,
  prepareChartBars,
  toCandleSeriesData,
} from "@/lib/chart/chartBars";

function bar(ts: string, close: number, extra?: Partial<Bar>): Bar {
  return {
    symbol: "BTCUSDT",
    timeframe: "5m",
    ts_open: ts,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
    turnover: 0,
    ...extra,
  };
}

describe("expandInternalBarHoles", () => {
  it("inserts a single seam for skipped 5m opens", () => {
    const bars = [
      bar("2026-08-10T00:00:00Z", 100),
      bar("2026-08-10T00:20:00Z", 101),
    ];
    const expanded = expandInternalBarHoles(bars, "5m");
    expect(expanded).toHaveLength(3);
    expect(expanded.map((b) => b.ts_open)).toEqual([
      "2026-08-10T00:00:00Z",
      "2026-08-10T00:05:00.000Z",
      "2026-08-10T00:20:00Z",
    ]);
    expect(expanded.filter((b) => isHoleBar(b))).toHaveLength(1);
  });

  it("is idempotent", () => {
    const bars = [
      bar("2026-08-10T00:00:00Z", 100),
      bar("2026-08-10T00:20:00Z", 101),
    ];
    const once = expandInternalBarHoles(bars, "5m");
    const twice = expandInternalBarHoles(once, "5m");
    expect(twice).toHaveLength(once.length);
    expect(twice.every((b, i) => b.ts_open === once[i]?.ts_open && b.close === once[i]?.close)).toBe(
      true,
    );
  });
});

describe("nullIsolatedTeleports", () => {
  it("nulls a single floating bar", () => {
    const bars = [
      bar("2026-08-10T00:00:00Z", 100),
      bar("2026-08-10T00:05:00Z", 40),
      bar("2026-08-10T00:10:00Z", 101),
    ];
    const out = nullIsolatedTeleports(bars);
    expect(out[1]?.close).toBeNull();
    expect(out[0]?.close).toBe(100);
    expect(out[2]?.close).toBe(101);
  });

  it("keeps a real multi-bar gap", () => {
    const bars = [
      bar("2026-08-10T00:00:00Z", 100),
      bar("2026-08-10T00:05:00Z", 40),
      bar("2026-08-10T00:10:00Z", 41),
    ];
    const out = nullIsolatedTeleports(bars);
    expect(out.map((b) => b.close)).toEqual([100, 40, 41]);
  });
});

describe("toCandleSeriesData", () => {
  it("emits empty timeline slots for missing opens", () => {
    const data = toCandleSeriesData(
      [bar("2026-08-10T00:00:00Z", 100), bar("2026-08-10T00:10:00Z", 102)],
      "5m",
    );
    expect(data).toHaveLength(3);
    expect(data[0]).toMatchObject({ open: 100, close: 100 });
    expect(data[1]).toEqual({ time: expect.any(Number) });
    expect("open" in data[1]!).toBe(false);
    expect(data[2]).toMatchObject({ open: 102, close: 102 });
  });
});


describe("prepareChartBars", () => {
  it("sorts and deduplicates once while keeping the last update for each open", () => {
    const prepared = prepareChartBars(
      [
        bar("2026-08-10T00:05:00Z", 102),
        bar("2026-08-10T00:00:00Z", 100),
        bar("2026-08-10T00:05:00Z", 103),
      ],
      "5m",
    );
    expect(prepared.ordered.map((b) => b.close)).toEqual([100, 103]);
    expect(prepared.candles).toHaveLength(2);
    expect(prepared.candles[1]).toMatchObject({ close: 103 });
  });
});

describe("onlyTipOhlcChanged", () => {
  it("detects last-bar-only updates", () => {
    const prev = toCandleSeriesData(
      [bar("2026-08-10T00:00:00Z", 100), bar("2026-08-10T00:05:00Z", 101)],
      "5m",
    );
    const next = toCandleSeriesData(
      [bar("2026-08-10T00:00:00Z", 100), bar("2026-08-10T00:05:00Z", 102)],
      "5m",
    );
    expect(onlyTipOhlcChanged(prev, next)).toBe(true);
  });

  it("rejects a middle hole fill", () => {
    const hole = toCandleSeriesData(
      [bar("2026-08-10T00:00:00Z", 100), bar("2026-08-10T00:10:00Z", 102)],
      "5m",
    );
    const filled = toCandleSeriesData(
      [
        bar("2026-08-10T00:00:00Z", 100),
        bar("2026-08-10T00:05:00Z", 101),
        bar("2026-08-10T00:10:00Z", 102),
      ],
      "5m",
    );
    expect(onlyTipOhlcChanged(hole, filled)).toBe(false);
  });
});

describe("onlyTipVolumeChanged", () => {
  it("permits a current-volume update but rejects historical corrections", () => {
    const prev = [
      { time: 10 as UTCTimestamp, value: 2, color: "blue" },
      { time: 20 as UTCTimestamp, value: 3, color: "red" },
    ];
    expect(onlyTipVolumeChanged(prev, [...prev.slice(0, 1), { ...prev[1]!, value: 4 }])).toBe(true);
    expect(onlyTipVolumeChanged(prev, [{ ...prev[0]!, value: 5 }, prev[1]!])).toBe(false);
  });
});
