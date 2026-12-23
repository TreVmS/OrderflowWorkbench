import {describe,it,expect} from "vitest";
import {decodeTrades, mergeTrades,type WireTrade} from "./analytics";
import {optionTradeWire} from "./tradeObservations";
import {completeAmount,tapeCoverage} from "./tapeMetrics";
const ts=Date.UTC(2026,11,19);
const base={trade_id:"venue-id",symbol:"BTC-30DEC27-50000-C",strike:50000,option_type:"call",aggressor_side:"sell",size:1,price:.02,iv:50,index_price:50000,exchange_timestamp:ts,received_timestamp:ts+1000};
const trade=(changes:Record<string,unknown>={})=>decodeTrades([optionTradeWire({...base,...changes},"BTC")!])[0];
const old:WireTrade=["venue-id",ts,base.symbol,50000,1,1,1,.02,50,50000,0];

describe("replayed option trade identity and coverage",()=>{
 it("a previously ambiguous legacy BUY becomes a sourced SELL of $1000, without double counting",()=>{
  const prior=decodeTrades([old]),incoming=trade();
  expect(completeAmount(tapeCoverage(prior).directional)).toBeNull();
  const out=mergeTrades(prior,[incoming,incoming]);expect(out).toEqual([incoming]);
  expect(tapeCoverage(out).gross).toEqual({rows:1,known:1,amount:1000});
  expect(completeAmount(tapeCoverage(out).directional)).toBe(-1000);
  expect(mergeTrades(out,prior)).toBe(out);expect(mergeTrades(out,[incoming])).toBe(out);
 });
 it("upgrades a missing modern price or side only on a stable matching execution",()=>{
  const noSide=trade({aggressor_side:""}),priced=trade(),noPrice=trade({price:null});
  expect(mergeTrades([noSide],[priced])).toEqual([priced]);
  expect(mergeTrades([noPrice],[priced])).toEqual([priced]);
  expect(mergeTrades([],[noPrice,priced])).toEqual(mergeTrades([],[priced,noPrice]));
  const zero=trade({price:0});expect(mergeTrades([noPrice],[zero])[0].premium).toBe(0);
  expect(mergeTrades([noSide],[noPrice])).toEqual([noSide]); // no evidence splicing
 });
 it("does not erase/reverse known fields or overwrite a confirmed exchange time, quantity or strike",()=>{
  const saved=[trade()];
  for(const change of [{aggressor_side:"buy"}, {price:-1}, {price:0}, {size:2}, {strike:55000},
    {exchange_timestamp:ts+3000}, {iv:null}, {index_price:null}])
    expect(mergeTrades(saved,[trade(change)])).toBe(saved);
  // A new execution-time timestamp may replace an expressly marked receipt-only timestamp.
  const received=trade({exchange_timestamp:null});expect(received.ts).toBe(ts+1000);expect(mergeTrades([received],saved)).toEqual(saved);
 });
 it("retains distinct symbols, imposes a repeatable display order on equal times, and doesn't churn on older capped replays",()=>{
  const a=trade({trade_id:"a"}),b=trade({trade_id:"b"}),other=trade({symbol:"BTC-30DEC27-51000-C",strike:51000,trade_id:"a"});
  for(const batch of [[b,other,a],[other,a,b]])expect(mergeTrades([],batch).map(t=>[t.sym,t.id])).toEqual([[a.sym,"a"],[a.sym,"b"],[other.sym,"a"]]);
  const prev=[a,b];expect(mergeTrades(prev,[trade({trade_id:"outside",exchange_timestamp:ts-1})],2)).toBe(prev);
 });
});
