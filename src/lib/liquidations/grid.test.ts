import { describe, expect, it } from "vitest";
import { buildGrid, clusterPrints, exposurePixels, logicalOf } from "./grid";
import { sideFirstHorizons, type LiquidationMap } from "./map";
import type { Print } from "./prints";

const step = 300_000;
function fakeMap(timestamps: number[], candles: number[], bins = 4): LiquidationMap {
  const n = timestamps.length * bins;
  return {
    shape: [timestamps.length, bins], timestamps, interval_ms: step, as_of: timestamps.at(-1)!, current_price: 100,
    price_edges: Array.from({ length: bins + 1 }, (_, i) => 98 + i),
    candles: candles.map((t, i) => ({ timestamp: t, open: 100, high: 101 + i, low: 99 - i, close: 100.5, volume: 1 })),
    tiles: { long: new Float32Array(n).fill(10), short: new Float32Array(n), confidence: new Float32Array(n).fill(1), real_long: new Float32Array(n), real_short: new Float32Array(n), real_unknown: new Float32Array(n) },
  } as unknown as LiquidationMap;
}

describe("buildGrid", () => {
  it("puts columns and candles on one uniform bar grid and leaves gaps empty", () => {
    const g = buildGrid(fakeMap([0, step, 3 * step], [0, step, 3 * step, 4 * step]));
    expect(g.times).toEqual([0, step, 2 * step, 3 * step, 4 * step]);
    expect(g.columnSlot).toEqual([0, 1, 3]);
    expect(g.candles[2]).toBeNull();
    expect(g.candles[4]).not.toBeNull();
  });
  it("merges finer candles into one bar per slot", () => {
    const g = buildGrid(fakeMap([0, step], [0, 60_000, step]));
    expect(g.candles[0]).toMatchObject({ high: 102, low: 98 });
  });
  it("places a time inside its bar: bar i is centred on index i", () => {
    const g = buildGrid(fakeMap([0, step], [0]));
    expect(logicalOf(g, 0)).toBe(-0.5);
    expect(logicalOf(g, step / 2)).toBe(0);
  });
});

describe("exposurePixels", () => {
  it("has one pixel per grid slot and price bin, empty where the map has no column", () => {
    const map = fakeMap([0, 2 * step], [0, 2 * step]);
    const px = exposurePixels(map, buildGrid(map), "estimated", 1);
    expect([px.width, px.height]).toEqual([3, 4]);
    const alpha = (x: number, y: number) => px.data[(y * 3 + x) * 4 + 3];
    expect(alpha(0, 0)).toBeGreaterThan(0);
    expect(alpha(1, 0)).toBe(0);
    expect(alpha(2, 3)).toBeGreaterThan(0);
  });
});

describe("clusterPrints", () => {
  const print = (notional: number, side: Print["side"] = "long"): Print => ({ timestamp: 0, price: 100, notional, side, exchange: "okx" });
  it("merges same-side prints a few pixels apart into one mark at the weighted centre", () => {
    const marks = clusterPrints([{ x: 10, y: 10, print: print(100) }, { x: 11, y: 10, print: print(300) }, { x: 10, y: 10, print: print(50, "short") }]);
    expect(marks).toHaveLength(2);
    const long = marks.find((m) => m.side === "long")!;
    expect(long.notional).toBe(400);
    expect(long.count).toBe(2);
    expect(long.x).toBeCloseTo(10.75);
  });
  it("orders marks small to large so the largest is drawn on top", () => {
    const marks = clusterPrints([{ x: 0, y: 0, print: print(500) }, { x: 50, y: 0, print: print(5) }]);
    expect(marks.map((m) => m.notional)).toEqual([5, 500]);
  });
});

describe("sideFirstHorizons", () => {
  const pressure = { long_level: 1, short_level: 2, "1h": { short_first: .3, long_first: .3, neither: .4 }, "4h": { short_first: .4, long_first: .4, neither: .2 } };
  const check = { checked: "2026-11-09", verified: {"4h":true}, holdout: "x", next_check: "y", result: {"4h":{skill_vs_simple:.1,skill_ci90:[.02,.12] as [number,number],neither_predicted:.2,neither_realised:.18}} };
  it("hides every horizon whose held-out check did not pass", () => {
    expect(sideFirstHorizons({ pressure, side_first: { long_level: 1, short_level: 2, verified: { "1h": false, "4h": false }, check } })).toEqual([]);
    expect(sideFirstHorizons({ pressure, side_first: { long_level: 1, short_level: 2, verified: { "1h": false, "4h": true }, check } })).toEqual(["4h"]);
  });
  it("hides odds with missing verification, incompatible bounds or incomplete outcomes", () => {
    expect(sideFirstHorizons({ pressure: null, side_first: null })).toEqual([]);
    expect(sideFirstHorizons({ pressure, side_first: null })).toEqual([]);
    const s={long_level:1,short_level:2,verified:{"4h":true},check};
    expect(sideFirstHorizons({pressure,side_first:{...s,long_level:.9}})).toEqual([]);
    const r=check.result["4h"];
    for(const result of [{...r,neither_predicted:NaN},{...r,neither_realised:1.02},{...r,skill_ci90:[0,.12] as [number,number]},{...r,skill_vs_simple:-.1}]){
      expect(sideFirstHorizons({pressure,side_first:{...s,check:{...check,result:{"4h":result}}}})).toEqual([]);
    }
    expect(sideFirstHorizons({pressure:{...pressure,"4h":{...pressure["4h"],neither:.6}},side_first:s})).toEqual([]);
  });
});
