import type {Bar,MetricPoint,MetricSeriesItem} from "@/lib/api/types";
import type {MetricInstance} from "@/lib/layout";
import type {Edition} from "@/lib/terminal/account";
import {customMetricDef,mergeCustomParams} from "@/lib/customMetrics/schema";
import {varianceRatioWindowFits} from "@/lib/quant/estimators";
import {computeCustomMetric} from "@/lib/customMetrics/compute";
import {isGoldTimeframe,readArcCandles} from "@/lib/api/candleContract";
import {timeframeMs} from "../liveCandles";
import {isFullUtcVwap,isSessionStep} from "./sessionVwap";
import {formula,formulaKey,inputsFor,type Input} from "./definitions";
import {localStudy,type Sample} from "./calculate";
import {resolveStudyParameters} from "./parameters";
import {evaluate} from "./expression";

export type InputSet=Partial<Record<Input,Record<string,unknown>[]>>;
export type Job={symbol:string;tf:string;venue:string;instances:MetricInstance[];bars:Bar[];library:Edition[];raw:InputSet;failed:Input[]};
export type Issue="missing"|"interval"|"warmup"|"unavailable"|"invalid"|"unsupported"|"limit"|"quiet"|"session_anchor"|"custom_vwap_anchor"|"dfa_window"|"invalid_parameters";
export type Problem={name:string;cause:Issue};
export type Result={series:MetricSeriesItem[];issues:Problem[]};
export const separate=(id:string)=>id==="custom.onchain"||id==="custom.liquidations";

const num=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:NaN;
const price=(v:unknown)=>num(v)>0?num(v):NaN;
const quantity=(v:unknown)=>num(v)>=0?num(v):NaN;
function sample(t:number,row?:Partial<Bar>):Sample{
 return {t,open:price(row?.open),high:price(row?.high),low:price(row?.low),close:price(row?.close),
   volume:quantity(row?.volume),turnover:quantity(row?.turnover),oi:NaN,notional:NaN,basis:NaN,funding:NaN,buy:NaN,sell:NaN,delta:NaN};
}
function joinGold(job:Job,inputs:Input[],step:number){
 if(!isGoldTimeframe(job.tf))return [];
 const byTime=new Map<number,Sample>();
 const valid=new Map<number,number>();
 let instrument:unknown;
 for(const input of inputs){
   const raw=job.raw[input]??[];
   const candles=input==="ohlcv"?readArcCandles(raw,job.tf,job.symbol):null;
   const prices=new Map(candles?.map(c=>[Date.parse(c.ts_open),c]));
   const seen=new Set<number>();
   for(const row of raw){
     const contract=String(row.symbol).toUpperCase().replace(/^([A-Z0-9]+)-(USDT|USDC|USD)-LINEAR-PERPETUAL$/,"$1$2");
     if(contract!==job.symbol.toUpperCase()||row.timeframe!==job.tf)throw Error("Mismatched inputs");
     if(row.instrument_id!=null){
       if(instrument!=null&&instrument!==row.instrument_id)throw Error("Mixed instruments");
       instrument=row.instrument_id;
     }
     const t=Date.parse(String(row.ts));
     if(!Number.isFinite(t)||t%step!==0||t+step>Date.now()||row.n_base_bars!==step/300000)continue;
     if(seen.has(t))throw Error("Ambiguous observations");
     seen.add(t);
     const r=byTime.get(t)??sample(t);
     switch(input){
       case "ohlcv":{
         const c=prices.get(t);
         if(!c||c.close==null)continue;
         r.close=c.close;r.volume=quantity(c.volume);break;
       }
       case "basis":r.basis=price(row.mark_price)-price(row.index_price);if(!Number.isFinite(r.basis))continue;break;
       case "oi":r.oi=quantity(row.open_interest);r.notional=quantity(row.open_interest_value);break;
       case "funding_pred":r.funding=num(row.funding_rate);if(!Number.isFinite(r.funding))continue;break;
       case "cvd":{
         r.buy=quantity(row.buy_qty);r.sell=quantity(row.sell_qty);r.delta=r.buy-r.sell;
         if(!Number.isFinite(r.delta))continue;
         break;
       }
     }
     valid.set(t,(valid.get(t)??0)+1);byTime.set(t,r);
   }
 }
 return Array.from(byTime.values()).filter(x=>valid.get(x.t)===inputs.length).sort((a,b)=>a.t-b.t);
}

export function segments<T>(rows:T[],time:(r:T)=>number,step:number){
 const groups:T[][]=[];
 let last=NaN;
 for(const row of rows){
   const current=time(row);
   if(!Number.isFinite(current)){last=NaN;continue;}
   if(current-last!==step)groups.push([]);
   groups[groups.length-1].push(row);
   last=current;
 }
 return groups;
}
function runStudio(bars:Bar[],edition:Edition,params:MetricInstance["params"]){
 const cols:Record<string,Float64Array>=Object.create(null);
 const {definition}=edition;
 for(const name of definition.inputs){
   if(!["open","high","low","close","volume"].includes(name))throw Error("Input");
   cols[name]=Float64Array.from(bars,b=>num(b[name as keyof Bar]));
 }
 const out=evaluate(definition.tree,cols,{...definition.parameters,...params});
 return bars.map((b,i)=>({ts_open:b.ts_open,value:Number.isFinite(out[i])?out[i]:null}));
}
function sparse(points:MetricPoint[],step:number){
 const result:MetricPoint[]=[];
 let prev=NaN;
 for(const p of points){
   const at=Date.parse(p.ts_open);
   if(at-prev>step)result.push({ts_open:new Date(prev+step).toISOString(),value:null});
   prev=at;result.push(p);
 }
 return result;
}
export function analyze(job:Job):Result{
 const series:MetricSeriesItem[]=[],issues:Problem[]=[];
 const step=timeframeMs(job.tf);
 const cache=new Map<string,Sample[]>();
 const now=Date.now();
 const isClosed=(b:Bar)=>step!=null&&Date.parse(b.ts_open)+step<=now&&b.timeframe===job.tf&&b.symbol===job.symbol&&b.coverage?.state!=="forming";
 const clean=job.bars.filter(b=>isClosed(b)&&b.close!=null&&Number.isFinite(b.close)&&b.coverage?.state!=="partial"&&b.coverage?.state!=="invalid");
 let sessionBars:Bar[]|null=null;
 const priceData=clean.map(b=>sample(Date.parse(b.ts_open),b));
 const groups=segments(clean,b=>Date.parse(b.ts_open),step??NaN);
 let applied=0;
 for(const instance of job.instances){
   const key=instance.metricId;
   if(!instance.visible||separate(key))continue;
   let points:MetricPoint[]=[],cause:Issue|undefined;
   const custom=customMetricDef(key), anchoredVwap=custom?.id==="custom.vwap";
   const name=formula(key)?.[1]??custom?.label??job.library.find(x=>"studio."+x.id===key)?.definition.name??key;
   const needs=inputsFor(key);
   const vrParams=custom?.id==="custom.hurst"?mergeCustomParams(custom,instance.params):null;
   try{
     if(++applied>64)cause="limit";
     else if((formula(key)&&resolveStudyParameters(key,instance.params).issue)||
       (vrParams&&!varianceRatioWindowFits(vrParams.window,vrParams.q)))cause="invalid_parameters";
     else if(!step||needs.length&&!isGoldTimeframe(job.tf)||(anchoredVwap||isFullUtcVwap(key))&&!isSessionStep(step))cause="interval";
     else if(needs.some(k=>job.failed.includes(k)))cause="unavailable";
     else if(key.startsWith("studio.")){
       const edition=job.library.find(d=>"studio."+d.id===key);
       if(!edition)cause="missing";
       else points=groups.flatMap(g=>runStudio(g,edition,instance.params));
     }else if(custom){
       // A session indicator keeps an invalidated anchor through every subsequent gap.
       points=anchoredVwap
         ? computeCustomMetric(key,instance.params,sessionBars??=job.bars.filter(isClosed),step)
         : groups.flatMap(g=>computeCustomMetric(key,instance.params,g));
     }else if(formula(key)){
       const id=needs.join(",");
       let rows=priceData;
       if(needs.length){
         if(!cache.has(id))cache.set(id,joinGold(job,needs,step));
         rows=cache.get(id)!;
       }
       if(!rows.length)cause="missing";
       else points=localStudy(key,instance.params,rows,step);
     }else cause="unsupported";
     if(!cause&&points.length&&points.at(-1)?.value==null){
       const f=formulaKey(key);
       if(anchoredVwap)cause="custom_vwap_anchor";
       else if(isFullUtcVwap(f))cause="session_anchor";
       else if(f==="dfa_2"||f==="dfa_2_fit_r2")cause="dfa_window";
     }
     if(!cause&&!points.some(p=>Number.isFinite(p.value)))cause=!points.length?"missing":key==="funding_shock"&&points.length>=10?"quiet":"warmup";
   }catch{cause="invalid";}
   if(cause)issues.push({name,cause});
   series.push({metric_id:instance.id,pipeline_timeframe:job.tf,points:sparse(points,step??Infinity)});
 }
 return {series,issues};
}
