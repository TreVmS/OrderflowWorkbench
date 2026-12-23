import type {FlowAlert} from "./wire";

export type PrintQuote = "USD"|"USDT"|"USDC";
// minUsd is accepted only for legacy 0.2.x requests during rollout. New clients send a percentile.
export type PrintPolicy = {mode:"auto"}|{mode:"manual";percentile:number}|{mode:"manual";minUsd:number};
type Reason="warming"|"gap"|"aggregate"|"unverified"|"stale"|"ready";
type Reading={symbol:string;venue:string;quote:PrintQuote;sample:number;thresholdUsd:number|null;reason:Reason;asOf:number;sampleFrom?:number|null};
export type PrintStatus={
  v:1;mode:PrintPolicy["mode"];state:"listening"|"warming"|"unavailable";
  observedCohorts:number;calibratedCohorts:number;thresholdUsd:number|null;
  percentile:number|null;minimum:number;readings:Reading[];
};
export type PrintInfo={venue:string;quote:PrintQuote;notional:number;threshold:number;mode:PrintPolicy["mode"];percentile?:number;sample?:number};
type Execution={symbol:string;venue:string;quote:unknown;ts:number;recvAt:number;price:number;qty:number;side:1|-1|null;granularity?:unknown;sequence?:number;id?:string};
type Sample={values:Float64Array;asOf:number;sampleFrom:number|null;maxTs:number;reason:Reason};
type Cohort={symbol:string;venue:string;quote:PrintQuote;last:number;lastSequence:number|null;reason:Reason;
  samples:{at:number;ts:number;usd:number}[];head:number;sealed:Sample|null};
type Candidate=Omit<Execution,"quote"|"side">&{side:1|-1;quote:PrintQuote;notional:number;prior:Sample;adaptiveThreshold:number|null};

export const PRINT_AUTO=99.5;
export const PRINT_BATCH_LIMIT=12;
export const PRINT_WINDOW=600000;
export const PRINT_REFRESH=5000;
export const PRINT_CAP=20000;
const MAX_COHORTS=128, SILENCE=90000;
export const validPercentile=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=95&&v<=99.95&&Math.abs(v*100-Math.round(v*100))<1e-6;
// Require five expected upper-tail observations and at least 500 individual fills.
export const printMinimum=(p:number)=>Math.max(500,Math.ceil(50000/(10000-Math.round(p*100))));
export const percentileOf=(p:PrintPolicy)=>p.mode==="auto"?PRINT_AUTO:"percentile" in p?p.percentile:null;
export function readPrintPolicy(q:URLSearchParams):PrintPolicy|null|false{
  const mode=q.get("print_mode"),raw=q.get("print_min_usd"),percentile=q.get("print_p");
  if(mode===null&&raw===null&&percentile===null)return null;
  if(["print_mode","print_min_usd","print_p"].some(k=>q.getAll(k).length>1))return false;
  if(mode==="auto"&&raw===null&&percentile===null)return {mode};
  if(mode!=="manual")return false;
  if(percentile!==null&&raw===null&&/^\d+(?:\.\d{1,2})?$/.test(percentile)&&validPercentile(Number(percentile)))return {mode,percentile:Number(percentile)};
  const minUsd=raw!=null&&/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(raw)?Number(raw):NaN;
  return percentile===null&&Number.isFinite(minUsd)&&minUsd>0?{mode,minUsd}:false;
}
const isQuote=(v:unknown):v is PrintQuote=>v==="USD"||v==="USDT"||v==="USDC";
const key=(symbol:string,venue:string)=>symbol+"\0"+venue;
export function printQuantile(sorted:ArrayLike<number>,percentile:number){
  if(!validPercentile(percentile)||sorted.length<printMinimum(percentile))return null;
  // Empirical inverse CDF (nearest rank), with integer basis points to avoid floating-point ties.
  return sorted[Math.ceil(sorted.length*Math.round(percentile*100)/10000)-1]??null;
}
function sample(c:Cohort,now:number):Sample{
  const asOf=Math.floor(now/PRINT_REFRESH)*PRINT_REFRESH;
  if(c.sealed?.asOf===asOf)return c.sealed;
  while(c.head<c.samples.length&&c.samples[c.head].at<asOf-PRINT_WINDOW)c.head++;
  if(c.head>2048){c.samples=c.samples.slice(c.head);c.head=0;}
  let end=c.samples.length;
  while(end>c.head&&c.samples[end-1].at>=asOf)end--;
  const start=Math.max(c.head,end-PRINT_CAP),values=new Float64Array(end-start);
  let maxTs=0;
  for(let i=start;i<end;i++){values[i-start]=c.samples[i].usd;maxTs=Math.max(maxTs,c.samples[i].ts);}
  values.sort();
  const reason=values.length&&asOf-c.samples[start].at>=30000?"ready":c.reason;
  return c.sealed={values,asOf,sampleFrom:start<end?c.samples[start].at:null,maxTs,reason};
}
function threshold(prior:Sample,policy:PrintPolicy){
  if("minUsd" in policy)return policy.minUsd;
  return prior.reason==="ready"?printQuantile(prior.values,percentileOf(policy)!):null;
}
function restart(c:Cohort,reason:Reason){
  c.samples=[];c.head=0;c.sealed=null;c.reason=reason;c.lastSequence=null;
}

/** One window per exact symbol and venue. Only contiguous, individual pre-filter
 * executions qualify. Unknown-side executions contribute size but cannot be a directional alert. */
export class MarketPrintMonitor {
  private cohorts=new Map<string,Cohort>();
  reset(symbol?:string,venue?:string){
    if(!symbol||!venue){this.cohorts.clear();return;}
    // A precise gap invalidates this venue’s window, not the fact that its
    // feed actually exists. A gap on aggregate-only input cannot make it eligible.
    const c=this.cohorts.get(key(symbol,venue));
    if(c)restart(c,c.reason==="aggregate"||c.reason==="unverified"?c.reason:"gap");
  }
  observe(e:Execution):Candidate|null{
    if(!isQuote(e.quote)||!Number.isFinite(e.recvAt)||!e.symbol||!e.venue)return null;
    const id=key(e.symbol,e.venue);
    let c=this.cohorts.get(id);
    if(!c||e.quote!==c.quote){
      if(!c&&this.cohorts.size>=MAX_COHORTS){
        let first=Infinity,old="";
        for(const [k,v] of this.cohorts)if(v.last<first){old=k;first=v.last;}
        this.cohorts.delete(old);
      }
      c={symbol:e.symbol,venue:e.venue,quote:e.quote,last:e.recvAt,lastSequence:null,samples:[],head:0,sealed:null,reason:"warming"};
      this.cohorts.set(id,c);
    }
    const usd=e.price*e.qty;
    if(e.recvAt<c.last||!Number.isFinite(e.ts)||e.ts<=0||e.recvAt-e.ts>15000||e.ts-e.recvAt>5000||!Number.isFinite(usd)||e.price<=0||e.qty<=0){
      restart(c,"gap");return null;
    }
    if(e.recvAt-c.last>SILENCE)restart(c,"gap");
    c.last=e.recvAt;
    if(e.granularity!=="individual_execution"||!e.id||!Number.isSafeInteger(e.sequence)||e.sequence!<=0){
      restart(c,e.granularity==="aggregate_trade"?"aggregate":"unverified");return null;
    }
    if(c.lastSequence!==null&&e.sequence!==c.lastSequence+1)restart(c,"gap");
    c.lastSequence=e.sequence!;
    if(c.reason==="aggregate"||c.reason==="unverified")c.reason="warming";
    const prior=sample(c,e.recvAt);
    c.samples.push({at:e.recvAt,ts:e.ts,usd});
    if(c.samples.length-c.head>PRINT_CAP)c.head++;
    if(c.head>4096){c.samples=c.samples.slice(c.head);c.head=0;}
    if(e.side==null||e.ts<prior.maxTs)return null;
    return {...e,side:e.side,quote:e.quote,notional:usd,prior,adaptiveThreshold:threshold(prior,{mode:"auto"})};
  }
  status(policy:PrintPolicy,now:number,transportOpen:boolean):PrintStatus{
    const readings:Reading[]=[];
    const percentile=percentileOf(policy);
    for(const [id,c] of this.cohorts){
      if(now-c.last>PRINT_WINDOW){this.cohorts.delete(id);continue;}
      const prior=sample(c,now),stale=!transportOpen||now-c.last>SILENCE;
      const verified=prior.reason!=="aggregate"&&prior.reason!=="unverified";
      const limit=stale||!verified?null:threshold(prior,policy);
      readings.push({symbol:c.symbol,venue:c.venue,quote:c.quote,sample:prior.values.length,thresholdUsd:limit,asOf:prior.asOf,sampleFrom:prior.sampleFrom,
        reason:stale?"stale":limit!==null?"ready":prior.reason==="ready"?"warming":prior.reason});
    }
    const calibratedCohorts=readings.filter(r=>r.reason==="ready").length;
    return {v:1,mode:policy.mode,observedCohorts:readings.length,calibratedCohorts,
      state:!transportOpen?"unavailable":calibratedCohorts?"listening":!readings.length||readings.some(r=>r.reason==="warming"||r.reason==="gap")?"warming":"unavailable",
      thresholdUsd:"minUsd" in policy?policy.minUsd:null,percentile,minimum:percentile?printMinimum(percentile):0,readings};
  }
}

export function qualifiedPrint(c:Candidate,policy:PrintPolicy,seq:number):FlowAlert|null{
  const limit=threshold(c.prior,policy),p=percentileOf(policy);
  if(limit===null||c.notional<limit)return null;
  return {id:"print-v2:"+c.ts+":"+seq,ts:c.ts,kind:"whale",symbol:c.symbol,price:c.price,side:c.side,qty:c.qty,
    marketPrint:{venue:c.venue,quote:c.quote,notional:c.notional,threshold:limit,mode:policy.mode,...(p?{percentile:p,sample:c.prior.values.length}:{})}};
}
export function offerPrint(queue:FlowAlert[],alert:FlowAlert){
  queue.push(alert);
  queue.sort((a,b)=>(b.marketPrint?.notional??0)-(a.marketPrint?.notional??0)||b.ts-a.ts);
  if(queue.length>PRINT_BATCH_LIMIT)queue.length=PRINT_BATCH_LIMIT;
}
