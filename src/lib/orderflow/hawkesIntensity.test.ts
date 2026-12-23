import { describe, expect, it } from "vitest";
import { branchingOf, HawkesTracker, replayIntensity, spikeLevel, type HawkesParams } from "./hawkesIntensity";

const params: HawkesParams = {
  mu: [0.5, 0.5],
  alpha: [[[3, 0.04], [1.5, 0.02]], [[1.5, 0.02], [3, 0.04]]],
  beta: [20, 0.2],
  level_now: 1,
  mu_now: [0.5, 0.5],
  rate: [1, 1],
  mark: { kappa: 0.5, cap: 20 },
};

describe("hawkes intensity", () => {
  it("branching ratio matches the spectral radius of sum(alpha/beta)", () => {
    expect(branchingOf(params)).toBeCloseTo(0.525, 6);
  });

  it("equals the baseline without trades", () => {
    const t = new HawkesTracker(params);
    expect(t.at(1000)).toEqual([0.5, 0.5]);
  });

  it("matches the closed form after one unit-mark trade and decays back", () => {
    const t = new HawkesTracker(params, [1]);
    t.push({ ts: 1000, qty: 1, side: 1 });
    const [buy, sell] = t.at(1000 + 100);
    const expBuy = 0.5 + 3 * Math.exp(-2) + 0.04 * Math.exp(-0.02);
    const expSell = 0.5 + 1.5 * Math.exp(-2) + 0.02 * Math.exp(-0.02);
    expect(buy).toBeCloseTo(expBuy, 9);
    expect(sell).toBeCloseTo(expSell, 9);
    const [late] = t.at(1000 + 3_600_000);
    expect(late).toBeCloseTo(0.5, 6);
  });

  it("is order independent in state: replay equals incremental pushes", () => {
    const trades = Array.from({ length: 50 }, (_, i) => ({ ts: 1000 + i * 137, qty: 1 + (i % 3), side: (i % 2 ? 1 : -1) as 1 | -1 }));
    const a = new HawkesTracker(params, trades.map((x) => x.qty));
    trades.forEach((x) => a.push(x));
    const { tracker } = replayIntensity(params, trades, 1000 + 50 * 137 + 500);
    expect(tracker.at(9000)[0]).toBeCloseTo(a.at(9000)[0], 12);
  });

  it("nudges equal timestamps instead of dropping them", () => {
    const t = new HawkesTracker(params, [1]);
    t.push({ ts: 1000, qty: 1, side: 1 });
    const before = t.at(1000.01)[0];
    t.push({ ts: 1000, qty: 1, side: 1 });
    expect(t.at(1000.01)[0]).toBeGreaterThan(before);
  });

  it("samples a grid ending at now and classifies spikes", () => {
    const trades = Array.from({ length: 200 }, (_, i) => ({ ts: 10_000 + i * 50, qty: 1, side: 1 as const }));
    const { series } = replayIntensity(params, trades, 30_000, 20_000, 21);
    expect(series.at(-1)?.t).toBe(30_000);
    expect(Math.max(...series.map((p) => p.buy))).toBeGreaterThan(1);
    expect(spikeLevel(3.2)).toBe("spike");
    expect(spikeLevel(2)).toBe("elevated");
    expect(spikeLevel(1)).toBe("calm");
  });
});
