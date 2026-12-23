import { describe, expect, it } from "vitest";
import {
  activeMarketOverviewAnalytics, deriveMarketOverviewAnalytics, emptyMarketOverviewAnalytics, latestOverviewClose,
  OVERVIEW_ALTS, OVERVIEW_BTC, OVERVIEW_CACHE_AGE, OVERVIEW_HOUR as H, previousPercentile, type OverviewSources,
} from "./marketOverviewAnalytics";

const END = Date.parse("2026-02-20T10:00:00Z");
const NOW = END + 10*60_000;

function history(symbol: string, mult = 1, count = 913, tail: number | null = null) {
  let close = 100;
  const data = Array.from({ length: count }, (_, i) => {
    const j = i + 913 - count; // Same historical process on the suffix.
    const r = i === count-1 && tail !== null ? tail : (((3*j)%11)-5)*.0001*mult;
    close *= Math.exp(r);
    return { symbol, interval:"1h", ts:new Date(END-(count-i)*H).toISOString(),
      open:close, close, high:close, low:close, turnover:500, n_base_bars:12 };
  });
  return { data };
}

function sources(mult = 1): OverviewSources {
  return {
    [OVERVIEW_BTC]: { raw: history(OVERVIEW_BTC, mult) },
    ...Object.fromEntries(OVERVIEW_ALTS.map((sym,i)=>[sym,{ raw:history(sym, i<3 ? mult : -mult, 169) }])),
  };
}

describe("Market Overview analytics", () => {
  it("uses last closed UTC hour with grace; never uses the forming hour", () => {
    expect(latestOverviewClose(END+299_999)).toBe(END-H);
    expect(latestOverviewClose(END+300_000)).toBe(END);
    const src = sources();
    const btc = history(OVERVIEW_BTC);
    btc.data.push({ ...btc.data.at(-1)!, ts:new Date(END).toISOString(), close:5000 });
    src.BTCUSDT = {raw:btc};
    const a = deriveMarketOverviewAnalytics(src, END, NOW);
    expect(a.btcVolatility.asOf).toBe(new Date(END).toISOString());
    expect(a.btcVolatility.value).toBeLessThan(.3);
  });

  it("calibrates on the 30 earlier nonoverlapping same-hour windows; a sharp new move is not smoothed", () => {
    const src = sources();
    src.BTCUSDT = { raw:history(OVERVIEW_BTC, 1, 913, .08) };
    const a = deriveMarketOverviewAnalytics(src, END, NOW);
    expect(a.btcVolatility).toMatchObject({ percentile:100, observedHours:24, baselineDays:30, issue:null });
    expect(a.btcVolatility.value).toBeGreaterThanOrEqual(8);
    expect(a.btcMood.returnPercentile).toBe(100);
    expect(a.btcMood.value).toBeGreaterThan(99);
  });

  it("separates fully measured zero volatility from missing, with neutral confirmed all-flat mood", () => {
    const a = deriveMarketOverviewAnalytics(sources(0), END, NOW);
    expect(a.btcVolatility).toMatchObject({ value:0, percentile:50, observedHours:24, baselineDays:30 });
    expect(a.btcMood).toMatchObject({ value:50, returnPct:0, returnPercentile:50, upsideShare:50 });
    expect(a.altCorrelation).toMatchObject({ value:null, covered:0 }); // zero variance is undefined correlation
  });

  it("reports seven completed UTC days, not the still-open UTC day", () => {
    const x = deriveMarketOverviewAnalytics(sources(), END, NOW).btcMood.days;
    expect(x).toHaveLength(7);
    expect(x.at(-1)?.day).toBe("2026-02-19");
    expect(x[0]?.day).toBe("2026-02-13");
    expect(x.every(p=>p.value!=null)).toBe(true);
  });

  it("never invents a percentile or mood from fewer than 30 baseline days, but retains a valid raw RV", () => {
    const a = deriveMarketOverviewAnalytics({BTCUSDT:{raw:history(OVERVIEW_BTC,1,25)}}, END, NOW);
    expect(a.btcVolatility).toMatchObject({ percentile:null, issue:"baseline-incomplete", baselineDays:0, observedHours:24 });
    expect(a.btcVolatility.value).toBeGreaterThan(0);
    expect(a.btcMood.value).toBeNull();
  });

  it("breaks across absent, partial, contradictory-hour and unreported-count Gold slots", () => {
    for (const mode of ["missing","partial","conflict","unreported"] as const) {
      const raw = history(OVERVIEW_BTC), slot = raw.data[raw.data.length-13];
      if (mode === "missing") raw.data.splice(raw.data.length-13,1);
      if (mode === "partial") slot.n_base_bars=11;
      if (mode === "unreported") Object.assign(slot,{n_base_bars:null});
      if (mode === "conflict") raw.data.push({...slot, close:slot.close+1,high:slot.high+1});
      const a = deriveMarketOverviewAnalytics({ BTCUSDT:{raw} }, END, NOW);
      expect(a.btcVolatility,mode).toMatchObject({value:null,percentile:null,observedHours:22,issue:"missing-hours"});
      expect(a.btcMood.value,mode).toBeNull();
    }
  });

  it("does not fill the latest missing hour with a previous completed bar", () => {
    const raw=history(OVERVIEW_BTC);
    raw.data.pop();
    const a=deriveMarketOverviewAnalytics({BTCUSDT:{raw}},END,NOW);
    expect(a.btcVolatility).toMatchObject({ value:null, issue:"stale", asOf:new Date(END-H).toISOString() });
    expect(a.btcMood.value).toBeNull();
  });

  it("reports same-UTC 168-return pair coverage; flat and wrong/cross-interval rows do not pass", () => {
    const src = sources();
    const a = deriveMarketOverviewAnalytics(src, END, NOW);
    expect(a.altCorrelation.value).toBeCloseTo(1,10);
    expect(a.altCorrelation.covered).toBe(5);
    expect(a.altCorrelation.pairs.map(x=>x.observedHours)).toEqual([168,168,168,168,168]);

    const wrong = history("ETHUSDT",1,169);
    wrong.data[0].interval="5m";
    src.ETHUSDT = {raw:wrong};
    const b = deriveMarketOverviewAnalytics(src, END, NOW).altCorrelation;
    expect(b.covered).toBe(4);
    expect(b.value).toBeCloseTo(0,10);
    expect(b.pairs[0]).toMatchObject({value:null,observedHours:0});
    src.SOLUSDT = {raw:history("SOLUSDT",0,169)};
    expect(deriveMarketOverviewAnalytics(src,END,NOW).altCorrelation).toMatchObject({value:null,covered:3,issue:"not-enough-pairs"});
  });

  it("does not bridge a hole to count a two-hour return as one hour", () => {
    const src = sources(), raw = history("ETHUSDT",1,169);
    raw.data.splice(20,1); src.ETHUSDT={raw};
    const pair=deriveMarketOverviewAnalytics(src,END,NOW).altCorrelation.pairs[0];
    expect(pair).toMatchObject({ observedHours:166,value:null });
  });

  it("does not compute volume ranking or position-only OI from an unmatched Gold universe", () => {
    const a = deriveMarketOverviewAnalytics(sources(),END,NOW);
    expect(a.volume24).toEqual({percentile:null,issue:"turnover-universe-unverified"});
    expect(a.priceNeutralOi).toEqual({value:null,issue:"oi-and-mark-unmatched"});
  });

  it("treats an older source or expired cache as unavailable without erasing its timestamp", () => {
    const ready = deriveMarketOverviewAnalytics(sources(),END,NOW);
    const a = activeMarketOverviewAnalytics(ready,NOW+OVERVIEW_CACHE_AGE+1);
    expect(a?.btcVolatility).toMatchObject({value:null,percentile:null,issue:"stale",asOf:new Date(END).toISOString()});
    const b = activeMarketOverviewAnalytics(ready,END+H+300_000);
    expect(b?.btcMood.value).toBeNull();
    expect(b?.expectedThrough).toBe(new Date(END+H).toISOString());
    expect(emptyMarketOverviewAnalytics("pending",END).btcMood.issue).toBe("pending");
  });

  it("uses half-weight ties and refuses invalid percentile samples", () => {
    expect(previousPercentile(2,[1,2,2,3])).toBe(50);
    expect(previousPercentile(4,[1,2,2,3])).toBe(100);
    expect(previousPercentile(0,[1,2,2,3])).toBe(0);
    expect(previousPercentile(2,[1,NaN])).toBeNull();
  });
});
