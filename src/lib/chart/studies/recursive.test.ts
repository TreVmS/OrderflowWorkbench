import {describe,it,expect} from "vitest";
import {analyze,type Job} from "./engine";
import type {Bar} from "@/lib/api/types";
const base=Date.UTC(2025,0,1),step=300000,iso=(i:number)=>new Date(base+i*step).toISOString();
const cs=Array.from({length:460},(_,i)=>100+Math.cos(i/25)*24-.09*i+.03*(i%9)+.25*Math.sin(i/2));
function bar(i:number):Bar{
 const c=cs[i],o=cs[Math.max(i-1,0)],span=i<80?15+(i%21):1+(i%4);
 return {symbol:"BTCUSDT",timeframe:"5m",ts_open:iso(i),open:o,high:Math.max(c,o)+span,low:Math.min(c,o)-span,close:c,volume:2,turnover:2*c};
}
const keys=["atr","atr_normalized_14","atr_distance","rsi","macd","macd_signal","macd_histogram","parabolic_sar"];
function calc(bars:Bar[],opts=keys,param={length:40,smooth:5,fast:15,slow:50,signal:9}){
 return analyze({symbol:"BTCUSDT",venue:"bybit",tf:"5m",bars,raw:{},failed:[],library:[],instances:
 opts.map(metricId=>({id:metricId,metricId,layout:"stacked",visible:true,pipelineTimeframe:"5m",params:param}))} satisfies Job);
}
const avg=(a:number[])=>a.reduce((s,n)=>s+n,0)/a.length;
// Batch representations independent of the streaming implementation. Each
// Wilder/EMA value is a direct weighted sum from the fixed initial seed.
function weighted(samples:number[],span:number,ema=false){
 const init=ema?1:span;
 if(samples.length<init)return NaN;
 const alpha=ema?2/(span+1):1/span,w=1-alpha,steps=samples.length-init;
 let value=avg(samples.slice(0,init))*w**steps;
 for(let j=init;j<samples.length;j++)value+=alpha*samples[j]*w**(samples.length-1-j);
 return value;
}
function ref(rows:Bar[]){
 const x=rows.map(b=>b.close!),d=x.slice(1).map((v,i)=>v-x[i]),gain=d.map(v=>Math.max(v,0)),loss=d.map(v=>Math.max(-v,0));
 const trs=rows.slice(1).map((b,i)=>Math.max(b.high!-b.low!,Math.abs(b.high!-x[i]),Math.abs(b.low!-x[i])));
 const tr=weighted(trs,40),smoothing=Array.from({length:5},(_,i)=>{
  const end=d.length-4+i;
  if(end<40)return NaN;
  const g=weighted(gain.slice(0,end),40),l=weighted(loss.slice(0,end),40);return 100*g/(g+l);
 });
 const diff=(ls:number[])=>weighted(ls,15,true)-weighted(ls,50,true);
 const md=x.map((_,i)=>diff(x.slice(0,i+1))),signal=weighted(md,9,true),line=md.at(-1)!;
 let sar=NaN;if(x.length>=2){
 let rising=x[1]>x[0],af=.02,ep=rising?rows[0].high!:rows[0].low!;sar=rising?rows[0].low!:rows[0].high!;
 for(let i=1;i<rows.length;i++){
 const h=rows[i].high!,l=rows[i].low!,prior=rows.slice(Math.max(0,i-2),i),next=(1-af)*sar+af*ep;
 sar=rising?Math.min(next,...prior.map(v=>v.low!)):Math.max(next,...prior.map(v=>v.high!));
 if(rising?l<sar:h>sar){sar=ep;rising=!rising;ep=rising?h:l;af=.02;}
 else if(rising?h>ep:l<ep){ep=rising?h:l;af=Math.min(.2,af+.02);}
 }
 }
 return [tr,tr/x.at(-1)!,d.at(-1)!/tr,avg(smoothing),x.length<59?NaN:line,x.length<59?NaN:signal,x.length<59?NaN:line-signal,sar];
}
describe("continuous recursive studies",()=>{
 it("continues after the historical 120th bar and restarts the true warm-up at each gap, including an incomplete slot",()=>{
  const full=cs.map((_,i)=>bar(i)),gap=300,partial=389;
  const sliced=full.filter((_,i)=>i!==gap).map(b=>b.ts_open!==iso(partial)?b:{...b,coverage:{source:"venue" as const,baseTimeframe:"5m",actualBaseBars:0,expectedBaseBars:1,method:null,state:"partial" as const}});
  const r=calc(sliced);expect(r.issues).toEqual([]);
  const series=r.series.map(s=>new Map(s.points.map(p=>[p.ts_open,p.value])));
  for(const end of [5,39,40,44,58,59,119,120,199,299,301,325,342,360,388,390,400,434,459]){
    const from=end>partial?partial+1:end>gap?gap+1:0,expected=ref(full.slice(from,end+1));
    expected.forEach((v,j)=>{const actual=series[j].get(iso(end));if(Number.isFinite(v))expect(actual,`${keys[j]} @ ${end}`).toBeCloseTo(v,9);else expect(actual).toBeNull();});
  }
  expect(series.every(s=>s.get(iso(gap))===null&&s.get(iso(partial))===null)).toBe(true);
 });
 it("does not use an open candle without coverage metadata, treats an entirely motionless RSI as undefined, and accepts a 120-bar ATR",()=>{
  const flat=cs.slice(0,150).map((_,i)=>({...bar(i),open:100,close:100,high:100,low:100}));
  const forming={...bar(149),ts_open:new Date(Date.now()-1000).toISOString(),close:450};
  const r=calc([...flat,forming],["rsi","atr"],{length:120,smooth:5,fast:15,slow:50,signal:9});
  expect(r.series[0].points.every(p=>p.value===null)).toBe(true);
  expect(r.series[1].points.at(119)?.value).toBeNull();expect(r.series[1].points.at(120)?.value).toBe(0);
  expect(r.series.every(s=>s.points.at(-1)?.ts_open===iso(149))).toBe(true);
  const a=calc([...flat,{...bar(150),open:100,high:103,low:99,close:101}],["rsi"],{length:5,smooth:1,fast:15,slow:50,signal:9});expect(a.series[0].points.at(-1)?.value).toBe(100);
 });
});
