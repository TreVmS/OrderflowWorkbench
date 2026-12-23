import { describe, expect, it } from "vitest";
import { basisBp } from "./format";
import { FootprintEngine, roundHalfEven, valueArea, autoBaseStep, rowSizeLadder } from "./footprint";
import type { FootprintHistory, VenueInfo, WireTrade } from "./wire";

const VENUES: VenueInfo[] = [
  { exchange: "bybit", native: "BTCUSDT", sizeMultiplier: 1, tickSize: 0.1 },
  { exchange: "okx", native: "BTC-USDT-SWAP", sizeMultiplier: 1, tickSize: 0.1 },
];

const T0 = Date.UTC(2026, 8, 24, 17, 0, 0);

function history(
  rows: FootprintHistory["rows"],
  to: number,
  ohlc: FootprintHistory["ohlc"] = [],
  bars: FootprintHistory["bars"] = [],
): FootprintHistory {
  return {
    symbol: "BTCUSDT",
    code: "BTC",
    step: 10,
    from: T0,
    to,
    venues: VENUES,
    rows,
    ohlc,
    bars,
    liquidations: [],
    cellsFrom: T0,
    retentionMinutes: 60,
  };
}

describe("roundHalfEven", () => {
  it("matches Postgres rint on ties", () => {
    expect(roundHalfEven(8416.5)).toBe(8416);
    expect(roundHalfEven(8417.5)).toBe(8418);
    expect(roundHalfEven(-2.5)).toBe(-2);
    expect(roundHalfEven(8416.51)).toBe(8417);
    expect(roundHalfEven(8416.49)).toBe(8416);
  });
});

describe("FootprintEngine", () => {
  it("reconciles partial cells with the same closed minute's totals without double counting", () => {
    const e=new FootprintEngine(VENUES,10,{tfMinutes:1});
    e.loadHistory(history([[T0,84120,5,2,7,0]],T0+59999,[],[[T0,0,84100,84120,84090,84110,100,50,150]]));
    const [bar]=e.bars();
    expect([bar.buy,bar.sell,bar.trades,bar.delta]).toEqual([100,50,150,50]);
    expect(bar.levelCoverage).toBeCloseTo(7/150);
    expect(bar.cells.every(c=>c.absorption===0)).toBe(true);
    e.addTrades([[T0+60001,84130,3,1,0]]);
    expect(e.bars().map(b=>b.volume)).toEqual([150,3]);
  });
  it("does not include an open candle's post-cutoff totals in the live seam",()=>{
    const e=new FootprintEngine(VENUES,10,{tfMinutes:1});
    e.loadHistory(history([[T0,84120,5,2,7,0]],T0+30000,[],[[T0,0,84100,84130,84090,84130,100,50,150]]));
    e.addTrades([[T0+30001,84130,3,1,0]]);
    expect(e.bars()[0].volume).toBe(10);
  });
  it("keeps candles and last price on one venue and reseeds on venue switch", () => {
    const e=new FootprintEngine(VENUES,10,{venueMask:[true,false]});
    e.loadHistory(history([[T0,100,2,0,1,0],[T0,120,3,0,1,1]],T0+59999,
      [[T0,0,100,100,100,100,T0,T0+59000],[T0,1,120,120,120,120,T0,T0+59001]]));
    e.addTrades([[T0+60001,101,1,1,0],[T0+60002,125,1,1,1]]);
    expect(e.lastPrice).toBe(101);
    expect(e.bars()[0].close).toBe(100);
    e.setSettings({venueMask:[false,true]});
    expect(e.lastPrice).toBe(125);
    expect(e.bars()[0].close).toBe(120);
    expect(e.tape).toHaveLength(0);
  });
  it("does not infer absorption from a partially covered price-level bar", () => {
    const rows: FootprintHistory["rows"] = [[T0,84120,100,0,10,0],[T0,84110,1,0,1,0],[T0,84100,1,0,1,0]];
    const ohlc: FootprintHistory["ohlc"] = [[T0,0,84100,84120,84100,84100,T0,T0+59999]];
    const complete = new FootprintEngine(VENUES,10,{tfMinutes:5});
    complete.loadHistory(history(rows,T0+299999,ohlc));
    expect(complete.bars()[0].cells.some(c=>c.absorption!==0)).toBe(true);
    const partial = new FootprintEngine(VENUES,10,{tfMinutes:5});
    partial.loadHistory(history(rows,T0+299999,ohlc,[[T0+60000,0,84100,84120,84100,84100,1000,1000,100]]));
    expect(partial.bars()[0].levelCoverage).toBeLessThan(.1);
    expect(partial.bars()[0].cells.every(c=>c.absorption===0)).toBe(true);
  });
  it("aggregates history rows across venues and rows", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(
      history(
        [
          [T0, 84110, 2, 1, 5, 0],
          [T0, 84100, 1, 3, 4, 0],
          [T0, 84100, 0.5, 0.5, 2, 1],
        ],
        T0 + 59_999,
      ),
    );
    const [bar] = e.bars();
    expect(bar.cells.map((c) => c.price)).toEqual([84110, 84100]);
    expect(bar.buy).toBeCloseTo(3.5);
    expect(bar.sell).toBeCloseTo(4.5);
    expect(bar.delta).toBeCloseTo(-1);
    expect(bar.pocLevel).toBe(8410);
    expect(bar.open).toBeNull();
  });

  it("drops live trades at or before cutoff and quantizes the rest half-even", () => {
    const e = new FootprintEngine(VENUES, 10);
    const cutoff = T0 + 30_000;
    e.loadHistory(history([[T0, 84160, 1, 0, 1, 0]], cutoff));
    const trades: WireTrade[] = [
      [cutoff, 84165, 5, 1, 0],
      [cutoff + 1, 84165, 2, 1, 0],
      [cutoff + 2, 84175, 3, -1, 0],
    ];
    e.addTrades(trades);
    const [bar] = e.bars();
    const at = (p: number) => bar.cells.find((c) => c.price === p);
    expect(at(84160)?.buy).toBe(3);
    expect(at(84180)?.sell).toBe(3);
    expect(bar.trades).toBe(3);
  });

  it("ignores malformed live trades before they corrupt the book of price levels", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(history([], T0 - 1));
    e.addTrades([
      [T0 + 1, Number.NaN, 1, 1, 0],
      [T0 + 2, 84100, Number.POSITIVE_INFINITY, 1, 0],
      [T0 + 3, 84100, 1, 1, 5],
      [T0 + 4, 84100, 1, 0 as 1, 0],
    ]);
    expect(e.bars()).toHaveLength(0);
    expect(e.tape).toHaveLength(0);
  });

  it("keeps the adaptive large-trade threshold correct when the rolling window compacts", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(history([], T0 - 1));
    const trades: WireTrade[] = [];
    for (let i = 0; i < 2_500; i++) trades.push([T0 + i + 1, 84100, 100, 1, 0]);
    for (let i = 0; i < 2_500; i++) trades.push([T0 + i + 2_501, 84100, 1, 1, 0]);
    e.addTrades(trades);
    e.addTrades([[T0 + 5_001, 84100, 50, 1, 0]]);
    expect(e.bigTrades.at(-1)?.qty).toBe(50);
  });

  it("buffers live trades until history arrives", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.addTrades([[T0 + 50_000, 84000, 1, 1, 0]]);
    expect(e.bars()).toHaveLength(0);
    e.loadHistory(history([], T0 + 40_000));
    expect(e.bars()[0].buy).toBe(1);
  });

  it("builds exact OHLC for minutes fully observed live", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(history([], T0 - 1));
    e.addTrades([
      [T0 + 1_000, 84100, 1, 1, 0],
      [T0 + 2_000, 84150, 1, 1, 0],
      [T0 + 3_000, 84050, 1, -1, 0],
      [T0 + 4_000, 84120, 1, 1, 0],
    ]);
    const [bar] = e.bars();
    expect(bar.open).toBe(84100);
    expect(bar.high).toBe(84150);
    expect(bar.low).toBe(84050);
    expect(bar.close).toBe(84120);
    expect(bar.maxDelta).toBe(2);
    expect(bar.minDelta).toBe(0);
  });

  it("re-aggregates timeframe, row size and venue filter without refetching", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(
      history(
        [
          [T0, 84100, 1, 0, 1, 0],
          [T0 + 60_000, 84110, 0, 2, 1, 0],
          [T0 + 60_000, 84110, 4, 0, 1, 1],
        ],
        T0 + 119_999,
      ),
    );
    expect(e.bars()).toHaveLength(2);
    e.setSettings({ tfMinutes: 2 });
    expect(e.bars()).toHaveLength(1);
    e.setSettings({ rowMult: 5 });
    expect(e.bars()[0].cells).toHaveLength(1);
    expect(e.bars()[0].cells[0].price).toBe(84100);
    e.setSettings({ venueMask: [true, false] });
    expect(e.bars()[0].buy).toBe(1);
  });

  it("flags diagonal imbalances and stacked runs", () => {
    const e = new FootprintEngine(VENUES, 1, { imbalanceRatio: 3, stackedMin: 3, imbalanceMinQty: 1 });
    const rows: FootprintHistory["rows"] = [
      [T0, 105, 12, 1, 1, 0],
      [T0, 104, 12, 1, 1, 0],
      [T0, 103, 12, 1, 1, 0],
      [T0, 102, 1, 1, 1, 0],
      [T0, 101, 1, 9, 1, 0],
    ];
    e.loadHistory(history(rows, T0 + 59_999));
    const [bar] = e.bars();
    const byPrice = new Map(bar.cells.map((c) => [c.price, c]));
    expect(byPrice.get(105)!.buyImb).toBe(true);
    expect(byPrice.get(103)!.buyImb).toBe(true);
    expect(byPrice.get(102)!.buyImb).toBe(false);
    expect(byPrice.get(102)!.sellImb).toBe(false);
    expect(byPrice.get(101)!.buyImb).toBe(false);
    expect(bar.stacked).toEqual([{ side: 1, hiLevel: 105, loLevel: 103 }]);
    expect(e.zones()[0]).toMatchObject({ side: 1, loPrice: 103, hiPrice: 106, endT: null });
  });

  it("ends stacked buy zones on the first later low that breaks the run", () => {
    const e = new FootprintEngine(VENUES, 1, { imbalanceRatio: 3, stackedMin: 3, imbalanceMinQty: 1 });
    e.loadHistory(history([
      [T0, 105, 12, 1, 1, 0], [T0, 104, 12, 1, 1, 0], [T0, 103, 12, 1, 1, 0],
      [T0, 102, 1, 1, 1, 0], [T0, 101, 1, 9, 1, 0],
      [T0 + 60_000, 102, 1, 1, 1, 0],
    ], T0 + 119_999));
    expect(e.zones()[0]).toMatchObject({ side: 1, loLevel: 103, endT: T0 + 60_000 });
  });

  it("detects unfinished auctions and delta divergence", () => {
    const e = new FootprintEngine(VENUES, 1);
    e.loadHistory(history([], T0 - 1));
    e.addTrades([
      [T0 + 1, 100, 1, -1, 0],
      [T0 + 2, 101, 1, 1, 0],
      [T0 + 3, 102, 1, 1, 0],
      [T0 + 4, 102, 5, -1, 0],
      [T0 + 5, 101, 1, -1, 0],
      [T0 + 6, 102, 0.5, 1, 0],
    ]);
    const [bar] = e.bars();
    expect(bar.unfinishedHigh).toBe(true);
    expect(bar.unfinishedLow).toBe(false);
    expect(bar.delta).toBeLessThan(0);
    expect(bar.close! > bar.open!).toBe(true);
    expect(bar.divergence).toBe(-1);
  });

  it("tracks cumulative delta and naked POCs", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(
      history(
        [
          [T0, 84200, 5, 0, 1, 0],
          [T0, 84190, 1, 0, 1, 0],
          [T0 + 60_000, 84100, 0, 2, 1, 0],
          [T0 + 60_000, 84110, 0, 1, 1, 0],
        ],
        T0 + 119_999,
      ),
    );
    const bars = e.bars();
    expect(bars.map((b) => b.cvd)).toEqual([6, 3]);
    expect(e.nakedPocs()).toEqual([{ t: T0, level: 8420, price: 84200 }]);
  });

  it("handles the full 14-day minute window for naked POCs and reuses the result", () => {
    const minutes = 14 * 24 * 60;
    const rows: FootprintHistory["rows"] = [];
    for (let i = 0; i < minutes; i++) rows.push([T0 + i * 60_000, 10_000 + i, 1, 0, 1, 0]);
    const e = new FootprintEngine(VENUES, 1);
    e.loadHistory(history(rows, T0 + minutes * 60_000 - 1));
    expect(e.bars()).toHaveLength(minutes);
    const pocs = e.nakedPocs();
    expect(pocs).toHaveLength(minutes - 1);
    expect(pocs[0]).toEqual({ t: T0, level: 10_000, price: 10_000 });
    expect(e.nakedPocs()).toBe(pocs);
    expect(e.zones()).toEqual([]);
    expect(e.zones()).toBe(e.zones());
  });

  it("treats summary-only minute ranges as later touches for naked POCs", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(history(
      [[T0, 84200, 5, 0, 1, 0]],
      T0 + 119_999,
      [],
      [[T0 + 60_000, 0, 84100, 84200, 84000, 84100, 0, 0, 0]],
    ));
    expect(e.nakedPocs()).toEqual([]);
  });

  it("updates CVD and the live marker when only recent bars change", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(history([], T0 - 1));
    e.addTrades([[T0 + 1_000, 84100, 2, 1, 0]]);
    expect(e.bars().map((b) => [b.cvd, b.live])).toEqual([[2, true]]);
    e.addTrades([[T0 + 61_000, 84110, 1, -1, 0]]);
    expect(e.bars().map((b) => [b.cvd, b.live])).toEqual([[2, false], [1, true]]);
    e.addTrades([[T0 + 2_000, 84100, 0.5, -1, 0]]);
    expect(e.bars().map((b) => [b.cvd, b.live])).toEqual([[1.5, false], [0.5, true]]);
  });

  it("builds a visible-range volume profile with value area", () => {
    const e = new FootprintEngine(VENUES, 1);
    e.loadHistory(
      history(
        [
          [T0, 10, 1, 0, 1, 0],
          [T0, 11, 5, 5, 1, 0],
          [T0, 12, 2, 1, 1, 0],
          [T0 + 60_000, 11, 3, 0, 1, 0],
        ],
        T0 + 119_999,
      ),
    );
    const p = e.profile(T0, T0 + 60_000);
    expect(p.pocLevel).toBe(11);
    expect(p.total).toBe(17);
    expect(p.valLevel).toBeLessThanOrEqual(11);
    expect(p.vahLevel).toBeGreaterThanOrEqual(11);
  });
});

describe("minute bars before trade retention", () => {
  it("builds candle-and-stats bars without price levels and chains CVD into cell bars", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory(
      history(
        [[T0 + 60_000, 84100, 2, 1, 3, 0]],
        T0 + 119_999,
        [],
        [
          [T0, 0, 84000, 84150, 83990, 84120, 10, 4, 50],
          [T0, 1, 84001, 84149, 83991, 84119, 1, 3, 20],
        ],
      ),
    );
    const [old, fresh] = e.bars();
    expect(old.summaryOnly).toBe(true);
    expect(old.cells).toHaveLength(0);
    expect(old.volume).toBe(18);
    expect(old.delta).toBe(4);
    expect(old.high).toBe(84150);
    expect(old.low).toBe(83990);
    expect(fresh.summaryOnly).toBeUndefined();
    expect(fresh.cvd).toBe(5);
    expect(e.nakedPocs()).toEqual([]);
    expect(e.missingPriceLevelSlots(T0, T0 + 119_999)).toBe(2);
  });

  it("keeps liquidations from history and live", () => {
    const e = new FootprintEngine(VENUES, 10);
    e.loadHistory({ ...history([], T0), liquidations: [[T0 - 5, 84000, 1.5, -1, 0]] });
    e.addLiquidations([[T0 + 5, 84100, 0.2, 1, 1]]);
    expect(e.liquidations.map((l) => l.side)).toEqual([-1, 1]);
    expect(e.liquidations.map(l=>l.venue)).toEqual([0,1]);
    expect(e.liquidations[0].priceKind).toBe(VENUES[0].exchange === "bybit" ? "bankruptcy" : "unknown");
  });
});

describe("helpers", () => {
  it("valueArea covers the requested share", () => {
    const cells = [10, 11, 12, 13, 14].map((level, i) => ({ level, buy: [1, 2, 10, 3, 1][i], sell: 0 }));
    expect(valueArea(cells, 12, 0.7)).toEqual([12, 13]);
  });

  it("turns a mark-index price gap into basis points", () => {
    expect(basisBp(2695.4 - 2697, 2697)).toBeCloseTo(-5.93, 1);
    expect(basisBp(-0.0006, null)).toBeCloseTo(-6, 5);
    expect(basisBp(null, 2697)).toBeNull();
    expect(basisBp(0.014619 - 0.014620, 0.014620)).toBeCloseTo(-0.684, 3);
    expect(basisBp(0.6123 - 0.6120, 0.6120)).toBeCloseTo(4.902, 3);
  });

  it("row ladder and auto step stay on the tick grid", () => {
    expect(rowSizeLadder(0.1).slice(0, 4)).toEqual([0.1, 0.2, 0.5, 1]);
    expect(autoBaseStep(84000, 0.1)).toBe(5);
    expect(autoBaseStep(3000, 0.01)).toBe(0.2);
    expect(autoBaseStep(150, 0.01)).toBe(0.01);
  });
});
