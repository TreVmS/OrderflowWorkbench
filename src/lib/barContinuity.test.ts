import { describe, expect, it } from "vitest";
import {
  barsMissingBetween,
  isTipAppendOrUpdate,
  prependedBarCount,
  rightmostInternalGap,
  trailingMissingBars,
} from "@/lib/barContinuity";

describe("barsMissingBetween", () => {
  it("counts skipped 5m opens", () => {
    expect(barsMissingBetween(1000, 1000 + 5 * 60 * 3, "5m")).toBe(2);
  });

  it("returns 0 for adjacent bars", () => {
    expect(barsMissingBetween(1000, 1000 + 300, "5m")).toBe(0);
  });
});

describe("trailingMissingBars", () => {
  it("measures gap from last bar to current bucket", () => {
    const tf = 300;
    const nowBucket = Math.floor(1_700_000_000 / tf) * tf;
    const last = nowBucket - tf * 4;
    const bars = [{ ts_open: new Date(last * 1000).toISOString() }];
    expect(trailingMissingBars(bars, "5m", nowBucket * 1000 + 12_000)).toBe(4);
  });

  it("is 0 when tip is current", () => {
    const nowBucket = 1_700_000_000;
    const bars = [{ ts_open: new Date(nowBucket * 1000).toISOString() }];
    expect(trailingMissingBars(bars, "5m", nowBucket * 1000 + 1_000)).toBe(0);
  });
});

describe("rightmostInternalGap", () => {
  it("finds the live-edge hole", () => {
    const t0 = 1_700_000_000;
    const bars = [
      { ts_open: new Date(t0 * 1000).toISOString() },
      { ts_open: new Date((t0 + 300) * 1000).toISOString() },
      // gap of 3 missing 5m bars
      { ts_open: new Date((t0 + 300 * 5) * 1000).toISOString() },
    ];
    const gap = rightmostInternalGap(bars, "5m");
    expect(gap).toEqual({ missing: 3, endSec: t0 + 300 * 5 });
  });
});

describe("isTipAppendOrUpdate", () => {
  it("accepts tip update and append", () => {
    const prev = { count: 3, firstTime: 10, lastTime: 30 };
    expect(isTipAppendOrUpdate(prev, [{ time: 10 }, { time: 20 }, { time: 30 }])).toBe(true);
    expect(
      isTipAppendOrUpdate(prev, [{ time: 10 }, { time: 20 }, { time: 30 }, { time: 40 }]),
    ).toBe(true);
  });

  it("rejects middle inserts (gap fill)", () => {
    const prev = { count: 3, firstTime: 10, lastTime: 40 };
    expect(
      isTipAppendOrUpdate(prev, [
        { time: 10 },
        { time: 20 },
        { time: 30 },
        { time: 40 },
      ]),
    ).toBe(false);
  });
});

describe("prependedBarCount", () => {
  it("counts only older prefix", () => {
    expect(
      prependedBarCount(30, [{ time: 10 }, { time: 20 }, { time: 30 }, { time: 40 }]),
    ).toBe(2);
  });
});
