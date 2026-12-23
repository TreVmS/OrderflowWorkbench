import { describe, expect, it } from "vitest";
import { kyleLambda, microprice, orderFlowImbalance, rollSpread, vpin, type FlowBar } from "./microstructure";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}

describe("vpin", () => {
  it("is ~0 for balanced flow and 1 for one-sided flow", () => {
    const balanced: FlowBar[] = Array.from({ length: 500 }, (_, i) => ({ t: i, open: 1, close: 1, buy: 5, sell: 5, volume: 10 }));
    const oneSided: FlowBar[] = Array.from({ length: 500 }, (_, i) => ({ t: i, open: 1, close: 1, buy: 10, sell: 0, volume: 10 }));
    expect(vpin(balanced, 40).value).toBeCloseTo(0, 12);
    expect(vpin(oneSided, 40).value).toBeCloseTo(1, 12);
  });
  it("splits bars across bucket boundaries and reports a percentile", () => {
    const bars: FlowBar[] = Array.from({ length: 300 }, (_, i) => ({ t: i, open: 1, close: 1, buy: i < 250 ? 6 : 9, sell: i < 250 ? 4 : 1, volume: 10 }));
    const r = vpin(bars, 7, 20);
    expect(r.buckets).toBe(Math.floor(3000 / 7));
    expect(r.value!).toBeGreaterThan(0.5);
    expect(r.percentile).toBe(1);
  });
});

describe("kyleLambda", () => {
  it("recovers the impact slope from noisy data", () => {
    const r = rng(9);
    let p = 100;
    const bars: FlowBar[] = [{ t: 0, open: p, close: p, buy: 0, sell: 0, volume: 0 }];
    for (let i = 1; i < 3000; i++) {
      const delta = (r() - 0.5) * 200;
      const bp = 0.05 * delta + (r() - 0.5) * 4;
      p *= 1 + bp / 10_000;
      bars.push({ t: i, open: null, close: p, buy: Math.max(0, delta), sell: Math.max(0, -delta), volume: Math.abs(delta) });
    }
    const k = kyleLambda(bars)!;
    expect(k.lambda).toBeCloseTo(0.05, 2);
    expect(k.r2).toBeGreaterThan(0.8);
  });
});

describe("rollSpread", () => {
  it("recovers a bid-ask bounce spread", () => {
    const r = rng(4);
    const spread = 0.2;
    const mid = 100;
    const prices = Array.from({ length: 20000 }, () => mid + (r() < 0.5 ? spread / 2 : -spread / 2));
    expect(rollSpread(prices)! / ((spread / mid) * 10_000)).toBeCloseTo(1, 1);
  });
});

describe("book measures", () => {
  it("microprice leans toward the thinner side", () => {
    const m = microprice({ bids: [[99, 9]], asks: [[101, 1]] })!;
    expect(m.microprice).toBeCloseTo(100.8, 10);
    expect(m.imbalance).toBeCloseTo(0.8, 10);
  });
  it("OFI is positive when bids build and asks are lifted", () => {
    const snaps = [
      { bids: [[100, 5]] as [number, number][], asks: [[101, 5]] as [number, number][] },
      { bids: [[100, 8]] as [number, number][], asks: [[101, 5]] as [number, number][] },
      { bids: [[100.5, 4]] as [number, number][], asks: [[101, 2]] as [number, number][] },
    ];
    const r = orderFlowImbalance(snaps);
    expect(r.ofi).toBeGreaterThan(0);
    expect(r.n).toBe(2);
  });
});
