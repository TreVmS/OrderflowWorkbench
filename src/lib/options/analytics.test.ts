import { describe, expect, it } from "vitest";
import {
  black76,
  buildSurface,
  decodeChain,
  decodeTrades,
  findZeroGamma,
  hedgeFlow,
  mergeTrades,
  normCdf,
  parseExpiry,
  summarize,
  type WireChainRow,
  type WireTrade,
} from "@/lib/options/analytics";

const NOW = Date.UTC(2026, 8, 26, 8);

describe("signed delta flow coverage", () => {
  it("distinguishes unavailable deltas from observed zero delta flow", () => {
    const trades=decodeTrades([["a",NOW,"BTC-9OCT26-100000-C",100000,1,1,2,.01,50,100000,0,2]]);
    expect(hedgeFlow(trades,()=>undefined)).toEqual({units:null,usd:null,observations:0,usdObservations:0,total:1});
    expect(hedgeFlow(trades,()=>NaN)).toEqual({units:null,usd:null,observations:0,usdObservations:0,total:1});
    expect(hedgeFlow(trades,()=>0)).toEqual({units:0,usd:0,observations:1,usdObservations:1,total:1});
    expect(hedgeFlow(trades,()=>.5)).toEqual({units:1,usd:100000,observations:1,usdObservations:1,total:1});
  });
});

function row(sym: string, strike: number, kind: 1 | -1, iv: number, oi: number, fwd = 100_000): WireChainRow {
  const exp = parseExpiry(sym.split("-")[1])!;
  const g = black76(fwd, strike, (exp - NOW) / (365 * 86_400_000), iv / 100, kind)!;
  return [sym, strike, kind, iv, iv - 1, iv + 1, g.delta, g.gamma, 10, -20, oi, fwd, 0.01, NOW];
}

describe("parseExpiry", () => {
  it("rejects calendar rollover",()=>{expect(parseExpiry("31FEB26")).toBeNull();expect(parseExpiry("0OCT26")).toBeNull();});
  it("reads single- and double-digit days at 08:00 UTC", () => {
    expect(parseExpiry("28SEP26")).toBe(Date.UTC(2026, 8, 28, 8));
    expect(parseExpiry("3OCT26")).toBe(Date.UTC(2026, 9, 3, 8));
    expect(parseExpiry("PERPETUAL")).toBeNull();
  });
});

describe("black76", () => {
  it("matches textbook values", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3);
    const c = black76(100, 100, 1, 0.2, 1)!;
    const p = black76(100, 100, 1, 0.2, -1)!;
    expect(c.delta).toBeCloseTo(0.5398, 3);
    expect(c.delta - p.delta).toBeCloseTo(1, 6);
    expect(c.gamma).toBeCloseTo(0.01985, 4);
    expect(c.gamma).toBeCloseTo(p.gamma, 10);
  });
});

describe("summarize", () => {
  it("chooses the nearest exact zero instead of the first zero",()=>{expect(findZeroGamma([{spot:70,gex:0},{spot:90,gex:-1},{spot:100,gex:0},{spot:110,gex:1}],101)).toBe(100);});
  it("puts zero gamma between a put-heavy low strike and a call-heavy high strike", () => {
    const chain = decodeChain([
      row("BTC-30OCT26-90000-P", 90_000, -1, 50, 5000),
      row("BTC-30OCT26-90000-C", 90_000, 1, 50, 100),
      row("BTC-30OCT26-110000-C", 110_000, 1, 50, 5000),
      row("BTC-30OCT26-110000-P", 110_000, -1, 50, 100),
    ]);
    const s = summarize(chain, {}, NOW);
    expect(s.spot).toBe(100_000);
    expect(s.callWall).toBe(110_000);
    expect(s.putWall).toBe(90_000);
    expect(s.zeroGamma).not.toBeNull();
    expect(s.zeroGamma!).toBeGreaterThan(90_000);
    expect(s.zeroGamma!).toBeLessThan(110_000);
    expect(s.totals.pcr).toBeCloseTo(5100 / 5100, 6);
  });

  it("finds the crossing closest to spot", () => {
    const profile = [
      { spot: 80, gex: 1 },
      { spot: 90, gex: -1 },
      { spot: 100, gex: -1 },
      { spot: 110, gex: 1 },
    ];
    expect(findZeroGamma(profile, 104)).toBeCloseTo(105, 6);
  });
});

describe("surface", () => {
  it("drops expiries without enough quoted strikes", () => {
    const chain = decodeChain([
      row("BTC-30OCT26-90000-P", 90_000, -1, 55, 1),
      row("BTC-30OCT26-100000-C", 100_000, 1, 48, 1),
      row("BTC-30OCT26-110000-C", 110_000, 1, 50, 1),
      row("BTC-27NOV26-100000-C", 100_000, 1, 50, 1),
    ]);
    const s = buildSurface(chain, 100_000, 0.1, 400, 11, NOW);
    expect(s.expiries.map((e) => e.label)).toEqual(["30OCT26"]);
    expect(s.iv[0][5]).toBeCloseTo(48, 6);
  });
});

describe("flow", () => {
  it("deduplicates within a single incoming batch",()=>{const [trade]=decodeTrades([["a",NOW,"BTC-30OCT26-110000-C",110000,1,1,2,.01,50,100000,0,2]]);expect(mergeTrades([],[trade,trade])).toHaveLength(1);});
  it("signs premium bullish-positive and merges by id", () => {
    const wire: WireTrade[] = [
      ["a", NOW, "BTC-30OCT26-110000-C", 110_000, 1, 1, 2, 0.01, 50, 100_000, 0, 2],
      ["b", NOW + 1, "BTC-30OCT26-90000-P", 90_000, -1, 1, 1, 0.02, 55, 100_000, 1, 2],
    ];
    const [call, put] = decodeTrades(wire);
    expect(call.premium).toBeCloseTo(2000, 6);
    expect(call.signed).toBeGreaterThan(0);
    expect(put.signed).toBeLessThan(0);
    const merged = mergeTrades([call], [call, put]);
    expect(merged.map((t) => t.id)).toEqual(["b", "a"]);
  });
});
