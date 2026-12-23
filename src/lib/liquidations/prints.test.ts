import { describe, it, expect } from "vitest";
import { mapPrintKind, mapPrints, summarizePrints, printsByBin, printRadius } from "./prints";
import type { LiquidationMap, SourceCoverage } from "./map";

function map(extra: Partial<LiquidationMap> = {}): LiquidationMap {
  const rows = 3, bins = 64, n = rows * bins, zero = () => new Float32Array(n);
  const real_long = zero(); real_long[1 * bins + 10] = 500;
  return {
    symbol: "BTCUSDT", range: "24h", shape: [rows, bins], timestamps: [1000, 2000, 3000], interval_ms: 1000, as_of: 3000,
    price_edges: Array.from({ length: bins + 1 }, (_, i) => 100 + i),
    tiles: { long: zero(), short: zero(), confidence: zero(), real_long, real_short: zero(), real_unknown: zero() },
    ...extra,
  } as unknown as LiquidationMap;
}
const ev = (timestamp: number, price: number, quantity: number, position_side: string, exchange: string) =>
  ({ timestamp, price, reported_price: price, price_kind: "execution", reference_kind: "execution", exchange, position_side, quantity });

describe("registered liquidations", () => {
  it("uses exchange events inside the window and keeps the side from position_side", () => {
    const m = map({ events: [ev(500, 110, 1, "long", "binance"), ev(1500, 120, 2, "short", "bybit"), ev(2500, 130, 1, "", "okx"), ev(9000, 120, 1, "long", "okx")] });
    const p = mapPrints(m);
    expect(p.map((x) => x.side)).toEqual(["short", "unknown"]);
    expect(p[0].notional).toBe(240);
  });
  it("does not suppress reports on a contradictory or other-contract coverage envelope",()=>{
    const events=[ev(1000,111,1,"long","bybit"),ev(1500,112,1,"short","binance"),ev(2500,113,1,"short","okx")];
    const c:SourceCoverage={symbol:"BTCUSDT",start_exclusive:1000,end_inclusive:2500,interval_ms:300000,
      expected_per_venue:0,truncated:false,sources:[]};
    expect(mapPrints(map({events,source_coverage:c})).map(x=>x.timestamp)).toEqual([1500,2500]);
    for(const broken of [{ ...c,symbol:"ETHUSDT" },{ ...c,start_exclusive:9000 },{ ...c,end_inclusive:NaN }])
      expect(mapPrints(map({events,source_coverage:broken})).map(x=>x.timestamp)).toEqual([1000,1500,2500]);
    expect(mapPrintKind(map({events:[]}))).toBe("reports");
    expect(mapPrintKind(map())).toBe("cells");
  });
  it("uses reported price for size and the causal proxy for marker position",()=>{
    const events=[{...ev(2500,110,2,"short","bybit"),reported_price:130,reference_kind:"causal_mark_proxy"}];
    expect(mapPrints(map({events}))[0]).toMatchObject({price:110,notional:260,reportedPrice:130});
    expect(mapPrints(map({events:[]}))).toEqual([]);
  });
  it("falls back to real tiles when the API sends no events", () => {
    const p = mapPrints(map());
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ side: "long", notional: 500, timestamp: 2000, price: 110.5 });
  });
  it("summarises totals, venues, largest prints and flags sampled venues", () => {
    const s = summarizePrints([
      { timestamp: 1, price: 1, notional: 10, side: "long", exchange: "binance" },
      { timestamp: 2, price: 1, notional: 30, side: "short", exchange: "bybit" },
      { timestamp: 3, price: 1, notional: 5, side: "unknown", exchange: "okx" },
    ], 2);
    expect(s.total).toBe(45);
    expect(s.bySide).toEqual({ long: 10, short: 30, unknown: 5 });
    expect(s.byVenue[0].exchange).toBe("bybit");
    expect(s.largest.map((p) => p.notional)).toEqual([30, 10]);
    expect(s.sampledVenues.sort()).toEqual(["binance", "okx"]);
  });
  it("sums registered notional per price bin over the whole window", () => {
    const m = map();
    const b = printsByBin(m, [
      { timestamp: 1000, price: 110.2, notional: 7, side: "long", exchange: "" },
      { timestamp: 3000, price: 110.9, notional: 3, side: "long", exchange: "" },
      { timestamp: 3000, price: 99, notional: 3, side: "short", exchange: "" },
    ]);
    expect(b.long[10]).toBe(10);
    expect(b.short.reduce((a, v) => a + v, 0)).toBe(0);
  });
  it("sizes markers by notional within fixed bounds", () => {
    expect(printRadius(0, 100)).toBe(1.5);
    expect(printRadius(100, 100)).toBe(7);
    expect(printRadius(1e9, 100)).toBe(7);
    expect(printRadius(25, 100)).toBeCloseTo(3.5);
    // Area grows with notional: four times the notional is twice the radius.
    expect(printRadius(64, 100) / printRadius(16, 100)).toBeCloseTo(2);
  });
});
