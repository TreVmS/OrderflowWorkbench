import { describe, expect, it } from "vitest";
import { LocalBook } from "./localBook";

describe("LocalBook", () => {
  it("drops stale seeded levels once live deltas cross them", () => {
    const b = new LocalBook();
    // Feed-style snapshot: stale bids above the market, stale asks below it.
    b.seed(
      [
        [84894, 1],
        [84100, 2],
      ],
      [
        [83244, 1],
        [84110, 3],
      ],
    );
    expect(b.bestBid()! < b.bestAsk()!).toBe(true);
    b.apply([[84150, 1]], [[84151, 1]], 1000);
    expect(b.bestBid()).toBe(84150);
    expect(b.bestAsk()).toBe(84151);
    expect(b.uncrossed).toBeGreaterThan(0);
  });

  it("deletes zero-size levels and replaces on snapshot", () => {
    const b = new LocalBook();
    b.apply([[100, 1], [99, 2]], [[101, 1]], 1);
    b.apply([[100, 0]], [], 2);
    expect(b.bestBid()).toBe(99);
    b.apply([[50, 1]], [[51, 1]], 3, true);
    expect(b.top(5)).toEqual({ bids: [[50, 1]], asks: [[51, 1]] });
  });

  it("keeps the newer side when a delta crosses an older level", () => {
    const b = new LocalBook();
    b.apply([[100, 1]], [[102, 1]], 1);
    b.apply([], [[99, 4]], 2);
    expect(b.bestAsk()).toBe(99);
    expect(b.bestBid()).toBeNull();
  });

  it("scales sizes by the venue multiplier", () => {
    const b = new LocalBook();
    b.apply([[100, 250]], [[101, 100]], 1);
    expect(b.top(1, 0.01)).toEqual({ bids: [[100, 2.5]], asks: [[101, 1]] });
  });
});
it("uncrosses a long snapshot without a per-removal rescan; corrected count is scoped to the latest genuine snapshot",()=>{
  const b=new LocalBook();
  b.apply(Array.from({length:2000},(_,i)=>[2500-i,1]),[[1000,2],[3500,1]],12,true);
  expect([b.bestBid(),b.bestAsk(),b.correctedSinceSnapshot]).toEqual([999,1000,1501]);
  b.apply([[40,4]],[[41,5]],13,true);expect(b.correctedSinceSnapshot).toBe(0);expect(b.uncrossed).toBe(1501);
});
