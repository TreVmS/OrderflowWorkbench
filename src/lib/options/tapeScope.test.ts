import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import FlowPanel from "@/components/options/FlowPanel";
import { decodeTrades, parseExpiry, type WireTrade } from "./analytics";
import { optionTradeWire } from "./tradeObservations";
import { applyTapeScope, liveTapeDelta, openTapeScope, scopeReason, tapeExpiries, tapeScope } from "./tapeScope";

const expiry=parseExpiry("30OCT26")!, day=86_400_000;
const base={symbol:"BTC-30OCT26-110-C",option_type:"call",strike:110,index_price:100,size:2,price:.01,trade_id:"a",aggressor_side:"buy",exchange_timestamp:expiry-day,received_timestamp:expiry-day+20,iv:50};
const row=(p:Record<string,unknown>={})=>decodeTrades([optionTradeWire({...base,...p},"BTC")!])[0];

describe("execution-time instrument scope",()=>{
  it("uses trade-time index including the exact ±10% boundary, not the current chain's spot",()=>{
    const s=tapeScope(.1,0,[]), a=row(),b=row({strike:111,symbol:"BTC-30OCT26-111-C"}),missing=row({index_price:null});
    expect(applyTapeScope([a,b,missing],s)).toEqual({matches:[a],outside:1,unobservable:1});
    expect(scopeReason(missing,openTapeScope)).toBe("match");
    expect(scopeReason(row({index_price:200}),s)).toBe("outside");
  });
  it("uses real execution-to-expiry time, not today, tomorrow's receipt substitute or contract-name order",()=>{
    const s=tapeScope(0,1,[]);
    expect(scopeReason(row(),s)).toBe("match");
    expect(scopeReason(row({exchange_timestamp:expiry-day-1}),s)).toBe("outside");
    expect(scopeReason(row({exchange_timestamp:expiry+1}),s)).toBe("outside");
    const fallback=row({exchange_timestamp:null,received_timestamp:expiry-4});
    expect(fallback.timeSource).toBe("receipt");expect(scopeReason(fallback,s)).toBe("unobservable");
  });
  it("keeps historical or temporarily absent selected expiries and doesn't widen results in a chain outage",()=>{
    const s=tapeScope(0,0,["29JAN27"]);
    const near=row(), late=row({symbol:"BTC-29JAN27-110-C"});
    expect([...s.expiryTimes]).toEqual([parseExpiry("29JAN27")]);
    expect(applyTapeScope([near,late],s).matches).toEqual([late]);
    expect(tapeExpiries([near],["29JAN27"]).map(e=>e.label)).toEqual(["30OCT26","29JAN27"]);
  });
  it("keeps an upstream v1 SELL but does not infer a buy, signed flow, zero price, or exact event time from ambiguous v1",()=>{
    const legacy:WireTrade=["x",expiry-day,"BTC-30OCT26-110-C",110,1,1,1,0,0,100,0];
    const b=decodeTrades([legacy])[0];expect(b).toMatchObject({side:null,price:null,iv:null,signed:null,legacy:true,timeSource:"unspecified"});
    expect(scopeReason(b,tapeScope(0,1,[]))).toBe("unobservable");
    const s:WireTrade=[...legacy];s[5]=-1;s[7]=.5;expect(decodeTrades([s])[0]).toMatchObject({side:-1,premium:50,signed:-50,timeSource:"unspecified"});
  });
  it("uses only fresh, unexpired, finite chain delta; observed zero is a value",()=>{
    const a={ts:expiry-500,expTs:expiry+day,delta:0};expect(liveTapeDelta(a,expiry,60)).toBe(0);
    for(const d of [undefined,{...a,delta:null},{...a,delta:2},{...a,expTs:expiry},{...a,ts:expiry+1},{...a,ts:expiry-60_000}])
      expect(liveTapeDelta(d,expiry,60)).toBeUndefined();
  });
  it("distinguishes no source, successful empty feed and retained tape",()=>{
    const text=(state:"loading"|"ready"|"retained"|"unavailable")=>renderToStaticMarkup(createElement(FlowPanel,{underlying:"BTC",trades:[],spot:0,deltaOf:()=>undefined,source:{underlying:"BTC",state,rejected:0}}));
    expect(text("ready")).toContain("No executions returned by the source.");expect(text("unavailable")).toContain("No prints received; retrying automatically.");
    expect(text("loading")).toContain("Reading the execution feed");expect(text("retained")).toContain("Showing previously received prints");
  });
});
