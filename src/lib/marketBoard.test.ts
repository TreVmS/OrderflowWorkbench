import {positioningPoints} from "./marketBoard";
import { describe, expect, it } from "vitest";
import { aggregateOiChange, breadth, foldDerivs, quadrant, regimeRead, type MarketRow } from "./marketBoard";

const H = 3_600_000;
const now = Date.parse("2026-10-18T12:40:00Z");
const hour = (i: number) => new Date(Date.parse("2026-10-18T12:00:00Z") - i * H).toISOString();

describe("market board folding", () => {
  it("derives hourly changes, range, OI change, CVD and basis from gold series", () => {
    const ohlcv = Array.from({ length: 25 }, (_, k) => {
      const i = 24 - k; // oldest first
      const close = 100 + k;
      return { ts: hour(i), close, high: close + 1, low: close - 1 };
    });
    ohlcv.unshift({ts:hour(25),close:99,high:100,low:98});
    const oi = Array.from({ length: 25 }, (_, k) => ({ ts: hour(24 - k), open_interest_value: 1000 + k * 10 }));
    const cvd = Array.from({length:24},(_,i)=>({ts:hour(i+1),buy_qty:75,sell_qty:25}));
    const basis = [{ ts: hour(0), basis: -0.5, index_price: 1000 }];
    const ohlcv5m = [{ ts: "2026-10-18T12:35:00Z", close: 124 }, { ts: "2026-10-18T11:35:00Z", close: 120 }];
    const d = foldDerivs({ ohlcv, ohlcv5m, oi, cvd, basis }, now);
    expect(d.spark).toHaveLength(25);
    // 1h back is 11:40: the 5m bar opened 11:35 closed then at 120.
    expect(d.chg1h).toBeCloseTo((124 / 120 - 1) * 100, 6);
    // Hourly reference closes: 12:00 at 123 vs 08:00 at 119, not the forming 12:00 bucket.
    expect(d.chg4h).toBeCloseTo((123 / 119 - 1) * 100, 6);
    expect(d.spark.at(-1)).toBe(123);
    expect(d.oiChg24).toBeCloseTo((1240 / 1000 - 1) * 100, 6);
    expect(d.cvdImb24).toBeCloseTo(50);
    expect(d.basisBps).toBeCloseTo(-5);
    expect(d.rangePos).toBeGreaterThan(0.9);
    expect(d.rv24).not.toBeNull();
  });

  it("returns empty metrics instead of throwing on missing series", () => {
    const d = foldDerivs({}, now);
    expect(d.chg1h).toBeNull();
    expect(d.oiChg24).toBeNull();
    expect(d.spark).toEqual([]);
  });

  it("summarises breadth and OI-weighted funding", () => {
    const rows: MarketRow[] = [
      { symbol: "BTCUSDT", price: 1, chg24: 1, vol24: 100, oi: 300, funding: 0.0001, ts: null },
      { symbol: "ETHUSDT", price: 1, chg24: 3, vol24: 100, oi: 100, funding: -0.0001, ts: null },
      { symbol: "XUSDT", price: 1, chg24: -2, vol24: 0, oi: null, funding: null, ts: null },
    ];
    const b = breadth(rows);
    expect(b.up).toBe(2);
    expect(b.down).toBe(1);
    expect(b.oiWeightedFunding).toBeCloseTo(0.00005);
    expect(b.altMinusBtc).toBeCloseTo(0.5 - 1);
    expect(b.histogram.reduce((s, n) => s + n, 0)).toBe(3);
    const oi = aggregateOiChange(rows, { BTCUSDT: { oiChg24: 50 } as never });
    expect(oi.pct).toBeCloseTo(50);
    expect(oi.covered).toBe(1);
  });

  it("reads price × OI quadrants and the market regime", () => {
    expect(quadrant(0, 5)).toBeNull();expect(quadrant(-2, -0)).toBeNull();expect(quadrant(NaN,1)).toBeNull();
    expect(quadrant(2, 5)).toBe("longsIn");
    expect(quadrant(-2, 5)).toBe("shortsIn");
    expect(quadrant(2, -5)).toBe("shortsOut");
    expect(quadrant(-2, -5)).toBe("longsOut");
    expect(regimeRead({up:70,down:30,total:100}, -1).key).toBe("squeeze");
    expect(regimeRead({up:30,down:70,total:100}, 2).key).toBe("pressure");
    expect(regimeRead({up:50,down:50,total:100}, 2).key).toBe("mixed");
  });
});

it("counts unknowns separately from axis points without turning an unknown notional into a $0 label",()=>{
 const r=(symbol:string,chg24:number|null,oi:number|null)=>({symbol,chg24,oi,vol24:null,funding:null,price:null,ts:null});
 const d=(oiChg24:number)=>({...({} as import("./marketBoard").MarketDerivs),oiChg24});
 const p=positioningPoints([r("BTCUSDT",2,null),r("BTCUSDC",0,23),r("ETHUSDT",null,40),r("ETHUSDC",1,20)],{BTCUSDT:d(3),BTCUSDC:d(-2),ETHUSDT:d(4)});
 expect(p).toEqual([{symbol:"BTCUSDT",chg:2,oi:3,size:null,q:"longsIn"},{symbol:"BTCUSDC",chg:0,oi:-2,size:23,q:null}]);
});
