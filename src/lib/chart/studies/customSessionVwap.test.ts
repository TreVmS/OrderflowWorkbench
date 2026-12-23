import {describe,expect,it,vi} from "vitest";
import type {Bar,CandleCoverage} from "@/lib/api/types";
import {demoBars,VWAP_DEMO_ANCHOR} from "@/lib/chart/demoMarket";
import {demoSeries} from "@/lib/chart/demoPaint";
import {analyze,type Job} from "./engine";

const step=300_000,base=Date.UTC(2024,0,1),tf="5m",symbol="BTCUSDT";
const full:CandleCoverage={source:"venue",baseTimeframe:tf,actualBaseBars:1,expectedBaseBars:1,method:null,state:"full-count"};
function bars(at=base,count=6):Bar[]{
 return Array.from({length:count},(_,i)=>{
   const close=100+10*i;
   return {symbol,timeframe:tf,ts_open:new Date(at+i*step).toISOString(),open:close,high:close+2,low:close-2,
     close,volume:1,turnover:null,coverage:full};
 });
}
function run(rows:Bar[],reset:number,timeframe=tf){
 return analyze({symbol,tf:timeframe,venue:"bybit",bars:rows,raw:{},failed:[],library:[],
   instances:[0,1,2].map(output=>({id:String(output),metricId:"custom.vwap",pipelineTimeframe:"chart",layout:"overlay",visible:true,params:{reset,output}}))} satisfies Job);
}
function last(r:ReturnType<typeof run>){return r.series.map(s=>s.points.at(-1)?.value);}
// Independent centred, volume-weighted reference for the line and both bands.
function reference(rows:Bar[]){
 const HLC3=(r:Bar)=>(r.high!+r.low!+r.close!)/3;
 const sum=(xs:number[])=>xs.reduce((a,b)=>a+b,0);
 const q=sum(rows.map(r=>r.volume!)),mean=sum(rows.map(r=>HLC3(r)*r.volume!))/q;
 const sd=Math.sqrt(sum(rows.map(r=>(HLC3(r)-mean)**2*r.volume!))/q);
 return [mean,mean+sd,mean-sd];
}

describe("chart worker's custom anchored VWAP",()=>{
 it.each([0,1,2])("keeps positive and observed zero volume distinct from unknown contribution (reset %s)",reset=>{
   const complete=bars(),zero=complete.map((b,i)=>i===2?{...b,volume:0}:b);
   for(const [input,mean] of [[complete,125],[zero,126]] as const){
     const r=run(input,reset);
     expect(last(r)[0]).toBe(mean);expect(r.issues).toEqual([]);
     last(r).forEach((value,k)=>expect(value).toBeCloseTo(reference(input)[k],9));
   }
   for(const bad of [{volume:null},{volume:-1},{volume:NaN},{high:null},{coverage:{...full,state:"partial" as const}},{coverage:{...full,state:"invalid" as const}}]){
     const r=run(complete.map((b,i)=>i===2?{...b,...bad}:b),reset);
     expect(last(r)).toEqual([null,null,null]);
     expect(r.issues.map(x=>x.cause)).toEqual(Array(3).fill("custom_vwap_anchor"));
     r.series.forEach((s,k)=>{
       expect(s.points[1].value).toBe(reference(complete.slice(0,2))[k]);
       expect(s.points.slice(2).every(p=>p.value===null)).toBe(true);
     });
   }
 });
 it.each([
   [0,Date.UTC(2024,0,2),Date.UTC(2024,0,1)],
   [1,Date.UTC(2024,0,8),Date.UTC(2024,0,7)], // Sunday is still the old week
   [2,Date.UTC(2024,2,1),Date.UTC(2024,1,29)], // leap-day month end
   [2,Date.UTC(2025,0,1),Date.UTC(2024,11,31)],
 ])("will restart only at the actual UTC boundary, never the first retained bar (reset %s)",(reset,next,lateAt)=>{
   const late=bars(lateAt+10*60_000), old=run(late,reset), fresh=bars(next);
   expect(last(old)).toEqual([null,null,null]);
   const r=run([...late,...fresh],reset);
   expect(last(r)[0]).toBe(125);expect(r.issues).toEqual([]);
   r.series.forEach((s,k)=>{
     expect(s.points.filter(p=>Date.parse(p.ts_open)<next).every(p=>p.value===null)).toBe(true);
     expect(s.points.find(p=>Date.parse(p.ts_open)===next)?.value).toBe(reference(fresh.slice(0,1))[k]);
   });
 });
 it.each([0,1,2])("does not mistake a regular gap for a larger configured interval; recovers on backfill (reset %s)",reset=>{
   const fullWindow=bars();
   for(const subset of [fullWindow.filter((_,i)=>i!==2),fullWindow.filter((_,i)=>i%2===0)]){
     const r=run(subset,reset);
     expect(last(r)).toEqual([null,null,null]);
     r.series.forEach(s=>expect(s.points.find(p=>p.ts_open===fullWindow[2].ts_open)?.value??null).toBeNull());
   }
   expect(last(run(fullWindow,reset))[0]).toBe(125);
 });
 it("requires a fixed timeframe aligned to the UTC start; no weekly, monthly or 7h guess",()=>{
   for(const unsupported of ["1w","1M","7h"]){
     const r=run(bars().map(b=>({...b,timeframe:unsupported})),1,unsupported);
     expect(r.issues.map(x=>x.cause)).toEqual(Array(3).fill("interval"));
     expect(r.series.every(s=>s.points.length===0)).toBe(true);
   }
   const hour=3_600_000, hourly=bars(base).map((b,i)=>({...b,timeframe:"1h",ts_open:new Date(base+i*hour).toISOString(),coverage:{...full,actualBaseBars:12,expectedBaseBars:12}}));
   expect(last(run(hourly,1,"1h"))[0]).toBe(125);
   expect(last(run(hourly.map((b,i)=>({...b,ts_open:new Date(base+i*hour+30*60_000).toISOString()})),1,"1h"))).toEqual([null,null,null]);
 });
 it("excludes a forming bar, accepts explicit timezone offsets, and never uses an observer's local clock",()=>{
   vi.useFakeTimers();vi.setSystemTime(base+5*step+1_000);
   try{
     const rows=bars();
     expect(last(run(rows,0))[0]).toBe(120); // last close arrived only for the fifth bar
     const offset=rows.map((b,i)=>({...b,ts_open:`2024-01-01T07:${String(i*5).padStart(2,"0")}:00+07:00`}));
     expect(last(run(offset,0))[0]).toBe(120);
     expect(last(run(rows.map(b=>({...b,ts_open:b.ts_open.slice(0,-1)})),0))).toEqual([null,null,null]);
   }finally{vi.useRealTimers();}
 });
 it("has no estimate before the first positive volume, and guide bands still draw in all three modes",()=>{
   const zero=bars().map(b=>({...b,volume:0}));
   expect(last(run(zero,0))).toEqual([null,null,null]);
   const withTrade=zero.slice(); withTrade[4]={...withTrade[4],volume:1};
   expect(last(run(withTrade,0))).toEqual([140,140,140]);
   const guide=demoBars("range",420,undefined,undefined,VWAP_DEMO_ANCHOR);
   for(const reset of [0,1,2])for(const output of [0,1,2]) expect(demoSeries("custom.vwap",guide,{reset,output}).every(Number.isFinite)).toBe(true);
 });
});
