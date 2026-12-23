import {describe,it,expect} from "vitest";
import {analyze,type Job} from "./engine";
import {chartCatalog,formulaKey} from "./definitions";
import {evaluate} from "./expression";
import type {Expression} from "@/lib/terminal/account";
import type {Bar} from "@/lib/api/types";
const step=300000,base=Date.UTC(2025,0,1);
const ts=(i:number)=>new Date(base+i*step).toISOString();
const bars:Bar[]=Array.from({length:165},(_,i)=>({
  symbol:"ETHUSDT",timeframe:"5m",ts_open:ts(i),open:100+i,high:103+i,low:99+i,close:101+i,volume:2,turnover:201+2*i,
}));
const job=(ids:string[]):Job=>({symbol:"ETHUSDT",venue:"bybit",tf:"5m",bars,library:[],raw:{},failed:[],
 instances:ids.map(metricId=>({metricId,id:"x-"+metricId,pipelineTimeframe:"5m",visible:true,layout:"stacked"}))});
const col=(...x:number[])=>({close:new Float64Array(x)});
const input={input:"close"};
const rolling=(op:string,n=2):Expression=>({op,args:[input,{number:n}]});
describe("portable chart studies",()=>{
 it("keeps the published language bounded even for an invalid wire response",()=>{
   const data=col(1,2,4,5);
   expect(Array.from(evaluate(rolling("lag"),data,{})).slice(2)).toEqual([1,2]);
   expect(Array.from(evaluate(rolling("sma"),data,{})).slice(1)).toEqual([1.5,3,4.5]);
   expect(Array.from(evaluate(rolling("ema"),data,{}))[2]).toBeCloseTo(3.1666666667);
   expect(Array.from(evaluate(rolling("stdev"),data,{}))[2]).toBeCloseTo(Math.SQRT2);
   expect(Array.from(evaluate(rolling("rv"),data,{}))[2]).toBeCloseTo(Math.SQRT2*Math.LN2);
   expect(evaluate(rolling("/",0),data,{})[1]).toBeNaN();
   for(const bad of [rolling("fetch"),rolling("lag",251),{input:"constructor"},{parameter:"valueOf"},{op:"-",args:[input]}]){
     expect(()=>evaluate(bad,data,{})).toThrow();
   }
   expect(()=>evaluate(rolling("sma"),data,{},false)).toThrow();
   let expr:Expression=input;
   for(let i=0;i<20;i++)expr={op:"neg",args:[expr]};
   expect(()=>evaluate(expr,data,{})).toThrow();
 });
 it("resets at a missing observation and does not create an execution price",()=>{
   const data=col(1,2,NaN,4,6);
   expect(Array.from(evaluate(rolling("sma"),data,{}))).toEqual([NaN,1.5,NaN,NaN,5]);
   const q=job(["returns_1","custom.sma","studio.new"]);
   q.bars=bars.filter((_,i)=>i!==160);
   q.library=[{id:"new",version:1,latest:2,author:"Analyst",definition:{name:"Mean",description:"",inputs:["close"],parameters:{},formula:"sma(close,2)",unit:"",tree:rolling("sma")}}];
   const {series}=analyze(q);
   for(const s of series)expect(s.points.find(p=>p.ts_open===ts(161))?.value).toBeNull();
   expect(series[2].points.at(-1)?.value).toBe(264.5);
   expect(q.bars).toHaveLength(164);
 });
 it("calculates local aliases, changes inputs and excludes incomplete buckets",()=>{
   const q=job(["rsi_17_sma_14","atr_14_wilder","volume_total_usd","roc"]);
   q.bars=[...bars,{...bars[164],close:null,ts_open:ts(165)}];
   const a=analyze(q);
   expect(a.issues).toEqual([]);
   expect(a.series.slice(0,3).map(s=>s.points.at(-1)?.value)).toEqual([100,4,529]);
   q.instances[3].params={length:2};
   expect(analyze(q).series[3].points.at(-1)?.value).toBeCloseTo(200/263);
   expect(formulaKey("spot_cvd_usd")).not.toBe("cvd_delta");
   expect(chartCatalog([]).every(x=>!!x.description)).toBe(true);
 });
 it("respects exact aggregate scope and differentiates zero, shock, failure and unsupported inputs",()=>{
   const q=job(["funding_rate","funding_shock","basis","spot_cvd_usd","cvd_delta"]);
   q.failed=["basis"];
   q.raw.funding_pred=bars.map((b,i)=>({symbol:"ETH-USDT-LINEAR-PERPETUAL",n_base_bars:1,timeframe:"5m",ts:b.ts_open,funding_rate:i===164?.02:0}));
   q.raw.cvd=[{symbol:"ETHUSDC",timeframe:"5m",ts:ts(1),buy_qty:0,sell_qty:0,n_base_bars:1}];
   const result=analyze(q);
   expect(result.series[0].points.at(-2)?.value).toBe(0);
   expect(result.series[1].points.at(-1)?.value).toBeCloseTo(47/Math.sqrt(48));
   expect(result.issues.map(x=>x.cause)).toEqual(["unavailable","unsupported","invalid"]);
   expect(analyze({...q,tf:"1m"}).issues[0].cause).toBe("interval");
   expect(analyze({...q,raw:{}}).issues[0].cause).toBe("missing");
 });
});
