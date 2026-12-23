import { describe, expect, it } from "vitest";
import { bookHoles, inHole, ResyncLog } from "./bookIntegrity";
import type { WireBook } from "./wire";

const f = (ts: number, venue = 0): WireBook => ({ ts, venue, bids: [], asks: [] });

describe("book holes on the heatmap", () => {
  it("returns nothing for a dense book", () => {
    const frames = Array.from({ length: 60 }, (_, i) => f(i * 1000));
    expect(bookHoles(frames, 0, 59_000)).toEqual([]);
  });

  it("marks time without samples, including the open tail", () => {
    const frames = [f(0), f(1000), f(100_000), f(101_000)];
    const holes = bookHoles(frames, 0, 200_000);
    expect(holes).toEqual([
      { from: 1000, to: 100_000, kind: "no_samples" },
      { from: 101_000, to: 200_000, kind: "no_samples" },
    ]);
    expect(inHole(holes, 50_000)).toBe(true);
    expect(inHole(holes, 100_500)).toBe(false);
  });

  it("ignores masked venues when looking for samples", () => {
    const frames = [f(0, 0), f(30_000, 1), f(60_000, 1), f(90_000, 0)];
    expect(bookHoles(frames, 0, 90_000, [true, false])).toEqual([{ from: 0, to: 90_000, kind: "no_samples" }]);
  });

  it("blanks a guard around each re-seed", () => {
    const frames = Array.from({ length: 20 }, (_, i) => f(i * 1000));
    expect(bookHoles(frames, 0, 19_000, [], [10_000])).toEqual([{ from: 7_000, to: 13_000, kind: "resync" }]);
  });

  it("logs counter increases, not the first reading", () => {
    const log = new ResyncLog();
    log.observe(5, 2, 1);
    log.observe(5, 2, 2);
    log.observe(6, 2, 3);
    log.observe(6, 3, 4);
    expect(log.times).toEqual([3, 4]);
  });
});
