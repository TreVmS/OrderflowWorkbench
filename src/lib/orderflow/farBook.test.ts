import { describe, expect, it } from "vitest";
import { binFar, farToRows, outsideCoverage } from "./farBook";

describe("far book", () => {
  it("bins levels geometrically and keeps the total", () => {
    const lv: [number, number][] = [[99, 1], [98.95, 2], [50, 5], [101, 7]];
    const bids = binFar(lv, 100, "bid");
    expect(bids.reduce((s, b) => s + b.qty, 0)).toBe(8);
    expect(bids.every((b) => b.hi <= 100.0001)).toBe(true);
  });
  it("drops the wrong side and levels beyond the span", () => {
    expect(binFar([[110, 1]], 100, "bid")).toEqual([]);
    expect(binFar([[1, 1]], 100, "bid", 0.001, 0.5)).toEqual([]);
  });
  it("spreads a bin over the rows it crosses", () => {
    const bins = [{ lo: 100, hi: 110, qty: 10 }];
    expect(farToRows(bins, 100, 105)).toBeCloseTo(5);
    expect(farToRows(bins, 105, 120)).toBeCloseTo(5);
  });
  it("removes the part the near book covers", () => {
    const out = outsideCoverage([{ lo: 90, hi: 110, qty: 20 }], 95, 105);
    expect(out.reduce((s, b) => s + b.qty, 0)).toBeCloseTo(10);
  });
});
