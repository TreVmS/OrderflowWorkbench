import { describe, expect, it } from "vitest";
import type { ChainRow } from "./analytics";
import { black76Price, payoffAtExpiry, resolveLegs, summarizeStrategy } from "./strategy";

const exp = Date.now() + 30 * 86_400_000;
const row = (strike: number, kind: 1 | -1, mark: number): ChainRow => ({ sym: `BTC-X-${strike}-${kind === 1 ? "C" : "P"}`, exp: "X", expTs: exp, strike, kind, iv: 50, bidIv: 49, askIv: 51, delta: kind === 1 ? 0.5 : -0.5, gamma: 0, vega: 0, theta: 0, oi: 1, fwd: 100, mark, ts: 0 });
const rows = [row(100, 1, 0.05), row(110, 1, 0.02), row(100, -1, 0.05)];

describe("option strategies", () => {
  it("prices a call and put with parity (r = 0)", () => {
    const c = black76Price(100, 100, 0.1, 0.5, 1), p = black76Price(100, 100, 0.1, 0.5, -1);
    expect(c - p).toBeCloseTo(0, 6);
    expect(c).toBeGreaterThan(0);
  });
  it("a bull call spread has bounded profit and loss", () => {
    const legs = resolveLegs([{ sym: rows[0].sym, side: 1, qty: 1 }, { sym: rows[1].sym, side: -1, qty: 1 }], rows);
    const s = summarizeStrategy(legs, 100);
    expect(s.netPremium).toBeCloseTo(5 - 2);
    expect(s.maxLoss).toBeCloseTo(3);
    expect(s.maxProfit).toBeCloseTo(7);
    expect(s.breakevens[0]).toBeCloseTo(103);
    expect(payoffAtExpiry(legs, 120)).toBeCloseTo(7);
  });
  it("a long straddle loses its premium and has two breakevens", () => {
    const legs = resolveLegs([{ sym: rows[0].sym, side: 1, qty: 1 }, { sym: rows[2].sym, side: 1, qty: 1 }], rows);
    const s = summarizeStrategy(legs, 100);
    expect(s.maxLoss).toBeCloseTo(10);
    expect(s.maxProfit).toBeNull();
    expect(s.breakevens.map((b) => Math.round(b))).toEqual([90, 110]);
    expect(s.popPct).not.toBeNull();
  });
});
