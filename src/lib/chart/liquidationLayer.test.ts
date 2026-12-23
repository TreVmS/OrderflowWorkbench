import { describe, expect, it } from "vitest";
import { closingSide, coverageNotice, fromRaw, mergeLiquidations, paneBars, sumByBar, type ChartLiquidation } from "./liquidationLayer";

const liq = (ts: number, usd: number, side: 1 | -1): ChartLiquidation => ({ ts, price: 100, usd, side });

describe("liquidation layer", () => {
  it("reads the side like the live hub", () => {
    expect(closingSide("binance", "SELL")).toBe(-1);
    expect(closingSide("binance", "BUY")).toBe(1);
    expect(closingSide("bybit", "Buy")).toBe(-1);
    expect(closingSide("bybit", "Sell")).toBe(1);
  });

  it("drops rows that are not numbers, prices the rest in USD and keeps the venue", () => {
    const rows = fromRaw([
      { ts: "2026-11-02T10:00:10Z", price: 100, quantity: 2, side: "SELL", exchange: "Binance" },
      { ts: "bad", price: 100, quantity: 2, side: "SELL", exchange: "binance" },
      { ts: "2026-11-02T10:00:11Z", price: 100, quantity: 0, side: "SELL", exchange: "binance" },
    ]);
    expect(rows).toEqual([{ ts: Date.parse("2026-11-02T10:00:10Z"), price: 100, usd: 200, side: -1, exchange: "binance" }]);
  });

  it("merges two reads without counting a row twice", () => {
    const a = [liq(1, 10, 1), liq(2, 10, -1)];
    const b = [liq(2, 10, -1), liq(3, 10, 1)];
    expect(mergeLiquidations(a, b).map((l) => l.ts)).toEqual([1, 2, 3]);
  });

  it("sums per bar, longs and shorts apart", () => {
    const list = [liq(1000, 10, -1), liq(1500, 20, -1), liq(1900, 30, 1), liq(2100, 40, 1)];
    expect(sumByBar(list, 1000)).toEqual([{ at: 1000, long: 30, short: 30 }, { at: 2000, long: 0, short: 40 }]);
    expect(sumByBar(list, 0)).toEqual([]);
  });
});

describe("pane bars", () => {
  const list = [liq(2100, 40, 1), liq(2500, 5, -1)];
  const bars = [0, 1000, 2000, 3000];

  it("leaves bars outside the covered window empty instead of zero", () => {
    const out = paneBars(list, bars, 1000, { from: 2000, to: 3000, complete: true });
    expect(out.map((b) => b.long)).toEqual([null, null, 5, null]);
    expect(out.map((b) => b.short)).toEqual([null, null, 40, null]);
  });

  it("gives a covered bar with no prints a real zero", () => {
    const out = paneBars([], bars, 1000, { from: 0, to: 4000, complete: true });
    expect(out.every((b) => b.long === 0 && b.short === 0)).toBe(true);
  });

  it("shows nothing before anything was read", () => {
    expect(paneBars(list, bars, 1000, null).every((b) => b.long === null)).toBe(true);
  });

  it("skips the bar the window starts inside, but keeps the bar still forming at the end", () => {
    const out = paneBars(list, bars, 1000, { from: 500, to: 3500, complete: true });
    expect(out.map((b) => b.long)).toEqual([null, 0, 5, 0]);
  });

  it("drops the unfinished last bar when the read stopped early", () => {
    const out = paneBars(list, bars, 1000, { from: 0, to: 3500, complete: false });
    expect(out.map((b) => b.long)).toEqual([0, 0, 5, null]);
  });
});

describe("coverage notice", () => {
  const base = { error: false, coverage: { from: 0, to: 100, complete: true }, eventCount: 3, venue: "", firstBar: 0, lastBar: 90 };
  it("is silent when the window covers the chart", () => {
    expect(coverageNotice(base)).toBe("none");
  });
  it("reports the first problem that applies", () => {
    expect(coverageNotice({ ...base, coverage: null, error: true })).toBe("error");
    expect(coverageNotice({ ...base, eventCount: 0 })).toBe("empty");
    expect(coverageNotice({ ...base, eventCount: 0, venue: "okx" })).toBe("venue-empty");
    expect(coverageNotice({ ...base, coverage: { from: 0, to: 50, complete: false } })).toBe("ends-early");
    expect(coverageNotice({ ...base, coverage: { from: 40, to: 100, complete: true } })).toBe("starts-late");
  });
});
