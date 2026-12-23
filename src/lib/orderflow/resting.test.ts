import { describe, expect, it } from "vitest";
import { restingByBar, restingQuantile } from "./resting";
import type { WireBook } from "./wire";

const frame = (ts: number, venue: number, bids: [number, number][], asks: [number, number][]): WireBook => ({ ts, venue, bids, asks });
const levelOf = (p: number) => Math.floor(p);

describe("resting limit orders per footprint bar", () => {
  it("averages samples per venue and sums venues", () => {
    const frames = [
      frame(0, 0, [[99.5, 10]], [[101.2, 4]]),
      frame(10, 0, [[99.5, 20]], [[101.2, 4]]),
      frame(20, 1, [[99.2, 6]], []),
    ];
    const out = restingByBar(frames, [{ t: 0, tEnd: 60 }], levelOf);
    const bar = out.get(0)!;
    expect(bar.samples).toBe(3);
    expect(bar.rows.get(99)).toBe(15 + 6);
    expect(bar.bids.get(99)).toBe(21);
    expect(bar.rows.get(101)).toBe(4);
  });

  it("splits frames by bar time and skips masked venues", () => {
    const frames = [frame(5, 0, [[10, 1]], []), frame(65, 0, [[10, 3]], []), frame(70, 1, [[10, 100]], [])];
    const out = restingByBar(frames, [{ t: 0, tEnd: 60 }, { t: 60, tEnd: 120 }], levelOf, [true, false]);
    expect(out.get(0)!.rows.get(10)).toBe(1);
    expect(out.get(60)!.rows.get(10)).toBe(3);
  });

  it("leaves bars without samples out", () => {
    const out = restingByBar([frame(500, 0, [[1, 1]], [])], [{ t: 0, tEnd: 60 }], levelOf);
    expect(out.size).toBe(0);
  });

  it("reads a quantile of row values", () => {
    const out = restingByBar([frame(0, 0, [[1, 1], [2, 2], [3, 3], [4, 4]], [])], [{ t: 0, tEnd: 60 }], levelOf);
    expect(restingQuantile(out.values(), 0)).toBe(1);
    expect(restingQuantile(out.values(), 1)).toBe(4);
  });
});
