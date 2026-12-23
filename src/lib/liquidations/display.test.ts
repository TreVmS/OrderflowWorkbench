import {describe,it,expect} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SourcePanel} from '@/components/liquidations/MapSources';
import {coverageStats,preferences,timedZeroCount,viewRange} from './display';
import type {LiquidationMap,SourceCoverage} from './map';

const complete:SourceCoverage={
 symbol:"BTCUSDT",interval_ms:300000,start_exclusive:120000,end_inclusive:86520000,expected_per_venue:288,
 truncated:false,sources:["binance","bitget","bybit","gate","okx"].map((exchange,i)=>({
   exchange,contract:"BTCUSDT",bars:288,paired:288,zero_oi:0,missing_bars:0,missing_oi:0,stale_rows:0,unknown_oi_time:0,
   last_price_at:86400000,last_oi_at:86400000,stale:false,in_model:true,
   reported:{long:i%2===0?8:0,short:0,unknown:0},feed:i%2===0?"sampled_per_symbol_second":"unsupported",plotted:i%2===0?7:0,
 })),
};
describe("liquidation map display",()=>{
 it("keeps venue source denominators separate from reports and from price placement",()=>{
  expect(coverageStats(complete)).toEqual({expected:288,priced:5,paired:5,reporting:3,events:24,plotted:21});
  const empty=structuredClone(complete);
  empty.sources.forEach(s=>{s.plotted=0;s.reported.long=0;s.zero_oi=1});
  expect(coverageStats(empty)).toMatchObject({paired:5,reporting:0,events:0});
 });
 it("does not certify full timed OI when source times are missing or stale",()=>{
  const snap=structuredClone(complete);snap.sources[0].unknown_oi_time=3;snap.sources[1].stale=true;
  expect(coverageStats(snap)).toMatchObject({priced:5,paired:3});
  snap.sources[2].unknown_oi_time=300;expect(coverageStats(snap)).toBeNull();
 });
 it("rejects invalid spans and impossible counts",()=>{
  expect(coverageStats({...complete,start_exclusive:720000})).toBeNull();
  const inconsistent=structuredClone(complete);inconsistent.sources[0].stale_rows=1;
  expect(coverageStats(inconsistent)).toBeNull();
  inconsistent.sources[0].paired--;
  expect(coverageStats(inconsistent)).toMatchObject({paired:4,reporting:3});
 });
 it("does not certify same-window OI when the declared interval and source timestamps contradict each other",()=>{
  for(const stamp of [null,complete.end_inclusive+1,complete.sources[0].last_price_at!+1]){
    const snap=structuredClone(complete);
    snap.sources[0].last_oi_at=stamp;
    expect(coverageStats(snap)).toBeNull();
  }
  const other=structuredClone(complete);
  other.sources[0].last_price_at=other.start_exclusive;
  expect(coverageStats(other)).toBeNull();
 });
 it("still counts observed reports separately if a real OI timestamp is old even without a stale flag",()=>{
  const snap=structuredClone(complete);
  snap.sources[0].last_oi_at=snap.end_inclusive-16*60_000;
  expect(coverageStats(snap)).toMatchObject({priced:5,paired:4,reporting:3,events:24,plotted:21});
 });
 it("renders a fresh, stale, and contradictory source window through the actual summary panel",()=>{
  const html=(c:SourceCoverage,ru=false)=>renderToStaticMarkup(h(SourcePanel,{ru,map:{
    symbol:c.symbol,range:"24h",source_coverage:c,venues:[],
  } as unknown as LiquidationMap}));
  expect(html(complete)).toContain("5 / 5");
  const stale=structuredClone(complete);
  stale.sources[0].last_oi_at=stale.end_inclusive-16*60_000;
  expect(html(stale)).toContain("4 / 5");
  expect(html(stale)).toContain("Stale OI");
  expect(html(stale,true)).toContain("Устаревший OI");
  stale.sources[0].last_oi_at=stale.end_inclusive+1;
  expect(html(stale)).toContain("Coverage for this period is unavailable.");
  expect(html(stale)).not.toContain("5 / 5");
 });
 it("does not turn a reported zero into a verified point without its source time",()=>{
  const snap=structuredClone(complete),v=snap.sources[0];
  v.zero_oi=2;expect(timedZeroCount(v)).toBe(2);
  v.unknown_oi_time=3;expect(timedZeroCount(v)).toBeNull();
  v.timed_zero_oi=1;expect(timedZeroCount(v)).toBe(1);expect(coverageStats(snap)).not.toBeNull();
  v.timed_zero_oi=3;expect(coverageStats(snap)).toBeNull();
  v.timed_zero_oi=0;v.unknown_oi_time=1;expect(coverageStats(snap)).toBeNull();
 });
 it("rejects invalid or fully hidden saved choices",()=>{
  expect(preferences({zones:false,prints:false,radius:2,contrast:10,exchange:"unknown",range:"1h"}))
   .toMatchObject({zones:true,prints:false,radius:.03,contrast:1,exchange:"",range:"24h"});
  expect(preferences({mode:"heatmap",side:"long",range:"7d",radius:0})).toMatchObject({mode:"heatmap",side:"long",range:"7d",radius:0});
 });
 it("centres the minimum visible price window on the reference, within calculated edges",()=>{
   const m={current_price:100,price_edges:[94,106]};
   expect(viewRange(m,.03)).toEqual([97,103]);
   expect(viewRange(m,.1)).toEqual([94,106]);
   expect(viewRange(m,0)).toEqual([94,106]);
 });
});
