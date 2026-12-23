import {describe,expect,it} from "vitest";
import {localStudy,type Sample} from "./calculate";
import {chartCatalog} from "./definitions";
import {analyze,type Job} from "./engine";

const step=300_000,base=Date.UTC(2025,2,12),id="cvd_divergence",at=(i:number)=>base+i*step;
const price="BTC-USDT-LINEAR-PERPETUAL",stamp=(i:number)=>new Date(at(i)).toISOString();
function rows(priceSlope:number,flowSlope:number,count=20){
 return Array.from({length:count},(_,i):Sample=>{
   const c=100+priceSlope*i,delta=4.1+flowSlope*i;
   return {t:at(i),open:c,high:c+1,low:c-1,close:c,volume:200+delta,turnover:c*(200+delta),basis:0,funding:.01+i*.0001,
     oi:10,notional:10*c,buy:100+delta,sell:100,delta};
 });
}

describe("price and taker-delta divergence on matching observations",()=>{
 it("a genuinely opposite slope is required in all 9 sign combinations, including a constant decimal delta",()=>{
   const signs=[-1,0,1];
   const oracle=[[0,0,1],[0,0,0],[1,0,0]];
   for(const [a,px] of signs.entries())for(const [b,flow] of signs.entries()){
     const fixture=rows(px,flow);
     const s=localStudy(id,{length:20},fixture,step);
     expect(s.at(-1)?.value,`price=${px}, flow=${flow}`).toBe(oracle[a][b]);
     if(flow===0)expect(localStudy("cvd_trend",{length:20},fixture,step).at(-1)?.value).toBe(0);
   }
 });

 it("missing closed CVD or price from the real join never bridges a gap or becomes a fake zero",()=>{
   const fixture=rows(1,-1,50);
   const payload=(r:Sample)=>({symbol:price,instrument_id:987654,timeframe:"5m",n_base_bars:1,ts:new Date(r.t).toISOString()});
   const q:Job={
     symbol:"BTCUSDT",venue:"bybit",tf:"5m",bars:[],library:[],failed:[],
     raw:{
       ohlcv:fixture.map(r=>({...payload(r),open:r.open,high:r.high,low:r.low,close:r.close,volume:r.volume})).filter((_,i)=>i!==34),
       cvd:fixture.map(r=>({...payload(r),buy_qty:r.buy,sell_qty:r.sell})).filter((_,i)=>i!==17),
     },
     instances:[{id,metricId:id,layout:"stacked",visible:true,pipelineTimeframe:"5m",params:{length:20}}],
   };
   const series=analyze(q).series[0].points;
   const value=(i:number)=>series.find(p=>p.ts_open===stamp(i))?.value;
   expect([8,17,18,26,34,35,43].map(value)).toEqual([null,null,null,null,null,null,null]);
   expect([9,16,27,33,44,49].map(value)).toEqual([1,1,1,1,1,1]);
 });

 it("documents existing provisional study windows without changing their saved outputs",()=>{
   const fixture=rows(1,-1,60),cat=new Map(chartCatalog([]).map(x=>[x.id,x.description]));
   for(const [key,n,first] of [["funding_zscore",48,9],["funding_percentile",48,9],["cvd_trend",20,9],
     ["cvd_divergence",20,9],["roll_std",48,20],["zscore",48,20],["hurst_exponent",100,20]] as const){
     expect(localStudy(key,{length:n},fixture,step).findIndex(p=>p.value!=null)).toBe(first);
     expect(cat.get(key)).toMatch(/provisional until n/);
     expect(cat.get(key)).toMatch(/consecutive/);
   }
   expect(cat.get("momentum_slope")).not.toMatch(/provisional/);
 });
});
