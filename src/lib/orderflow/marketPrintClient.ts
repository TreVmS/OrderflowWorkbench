import {PRINT_CAP,PRINT_WINDOW,percentileOf,printMinimum,type PrintPolicy,type PrintStatus} from "./marketPrint";
import type {FlowAlert} from "./wire";

// A sealed threshold is refreshed by the server every five seconds. A broken
// connection can go silent without the socket firing 'close'; don't leave a
// green probability/threshold up indefinitely. This timer never polls the API.
export const PRINT_STATUS_MAX_AGE=90_000;
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const safeCount=(x:unknown,limit:number)=>Number.isSafeInteger(x)&&Number(x)>=0&&Number(x)<=limit;
const quote=(v:unknown)=>v==="USD"||v==="USDT"||v==="USDC";
const venue=(v:unknown)=>typeof v==="string"&&/^[a-z][a-z0-9_-]{1,19}$/.test(v);

export function readPrintRows(value:unknown,policy:PrintPolicy):FlowAlert[]{
 const q=percentileOf(policy);
 return Array.isArray(value)?value.filter((r):r is FlowAlert=>{
  if(!r||typeof r.id!=="string"||!r.id||typeof r.symbol!=="string"||!r.symbol||!finite(r.ts)||r.ts<=0||r.ts>8.64e15||
    (r.side!==1&&r.side!==-1)||!finite(r.price)||!finite(r.qty))return false;
  if(r.kind==="stacked"||r.kind==="absorption")return true;
  if(r.kind!=="whale"||q===null||r.price<=0||r.qty<=0)return false;
  const p=r.marketPrint,nom=r.price*r.qty;
  return !!p&&venue(p.venue)&&quote(p.quote)&&finite(p.notional)&&finite(nom)&&
   Math.abs(p.notional-nom)<=Math.max(1e-8,nom*1e-8)&&finite(p.threshold)&&p.threshold>0&&p.notional>=p.threshold&&
   p.mode===policy.mode&&p.percentile===q&&safeCount(p.sample,PRINT_CAP)&&p.sample>=printMinimum(q);
 }):[];
}

export function readPrintStatus(raw:unknown,policy:PrintPolicy,now:number):PrintStatus|null{
 if(!raw||typeof raw!=="object")return null;
 const p=raw as PrintStatus,q=percentileOf(policy);
 if(q===null||p.v!==1||p.mode!==policy.mode||p.percentile!==q||p.minimum!==printMinimum(q)||p.thresholdUsd!==null||
    !["listening","warming","unavailable"].includes(p.state)||!safeCount(p.observedCohorts,128)||!safeCount(p.calibratedCohorts,p.observedCohorts)||
    !Array.isArray(p.readings)||p.readings.length!==p.observedCohorts)return null;
 const keys=new Set<string>();let ready=0;
 for(const r of p.readings){
  if(!r||typeof r.symbol!=="string"||!r.symbol||!venue(r.venue)||!quote(r.quote)||!safeCount(r.sample,PRINT_CAP)||!finite(r.asOf)||
    r.asOf<=0||r.asOf>now+10_000||!["gap","aggregate","stale","unverified","warming","ready"].includes(r.reason))return null;
  const k=r.symbol+"\0"+r.venue;if(keys.has(k))return null;keys.add(k);
  if(r.sampleFrom!=null&&(!finite(r.sampleFrom)||!r.sample||r.sampleFrom<=0||r.sampleFrom>r.asOf||r.sampleFrom<r.asOf-PRINT_WINDOW))return null;
  if(r.reason==="ready"){
   if(r.sample<p.minimum||!finite(r.thresholdUsd)||r.thresholdUsd<=0)return null;
   ready++;
  }else if(r.thresholdUsd!==null)return null;
 }
 if(ready!==p.calibratedCohorts||(p.state==="listening")!==(ready>0))return null;
 // An older sender labels an aggregate-only book as "warming": it cannot
 // calibrate without individual executions, no matter how long we wait.
 const liveInput=p.readings.some(r=>r.reason==="ready"||r.reason==="warming"||r.reason==="gap");
 return expirePrintStatus(p.state==="warming"&&p.readings.length&&!liveInput?{...p,state:"unavailable"}:p,now);
}
export const activePrintSample=(reason:string)=>reason==="ready"||reason==="gap"||reason==="warming";
export function expirePrintStatus(p:PrintStatus,now:number):PrintStatus{
 const timedOut=(r:PrintStatus["readings"][number])=>activePrintSample(r.reason)&&now-r.asOf>PRINT_STATUS_MAX_AGE;
 if(!p.readings.some(timedOut))return p;
 const readings=p.readings.map(r=>timedOut(r)?{...r,reason:"stale" as const,thresholdUsd:null}:r);
 const calibratedCohorts=readings.filter(r=>r.reason==="ready").length;
 return {...p,readings,calibratedCohorts,state:calibratedCohorts?"listening":readings.some(r=>r.reason==="warming"||r.reason==="gap")?"warming":"unavailable"};
}
