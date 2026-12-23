import {finite, positive, type Observation} from "./observations";
import { maxPain, selectRows, type ChainRow } from "@/lib/options/analytics";

const DAY_MS = 86_400_000;

export type ExpiryCoverage={rows:number; known:number; legacy:number; observedUsd:Observation; missingOi:number; missingForward:number};
/** Open interest of one expiry in USD (base quantity × forward). */
export type ExpiryPositions = {
  label: string;
  expTs: number;
  dte: number;
  oiUsd: Observation;
  callUsd: Observation;
  putUsd: Observation;
  /** Share of all listed open interest, 0..1. */
  share: Observation;
  /** Put / call open interest by notional; null without calls. */
  pcr: number | null;
  maxPain: number | null;
  coverage: ExpiryCoverage;
  fwd: number;
};

export type StrikePositions = { strike: number; callUsd: number; putUsd: number; totalUsd: number; share: number };

export type Positioning = {
  totalUsd: Observation;
  known:number; rows:number;
  expiries: ExpiryPositions[];
  /** Open interest that expires within 7 days, share 0..1. */
  within7d: Observation;
  /** Largest strikes by open interest across all expiries. */
  topStrikes: StrikePositions[];
  /** Share of all open interest in `topStrikes`. */
  topShare: Observation;
};

const usd=(r:ChainRow):Observation=>r.oi===0?0:positive(r.oi)&&positive(r.fwd)?r.oi*r.fwd:null;

/** Whole-chain percentages need every eligible contract. An individual expiry
 * can still have a valid absolute OI even when another expiry is incomplete. */
export function positioning(all:ChainRow[],now=Date.now(),nExpiries=6,nStrikes=6,universeComplete=true):Positioning{
 const rows=selectRows(all,{},now),byExp=new Map<string,ChainRow[]>(),byStrike=new Map<number,StrikePositions>();
 let known=0,sum=0;
 for(const r of rows){
  let list=byExp.get(r.exp);if(!list){list=[];byExp.set(r.exp,list);}list.push(r);
  const v=usd(r);if(v===null)continue;known++;sum+=v;
  const s=byStrike.get(r.strike)??{strike:r.strike,callUsd:0,putUsd:0,totalUsd:0,share:0};
  if(r.kind===1)s.callUsd+=v;else s.putUsd+=v;s.totalUsd+=v;byStrike.set(r.strike,s);
 }
 const total=universeComplete&&known===rows.length&&known>0?sum:null;
 const expiries:ExpiryPositions[]=[...byExp.entries()].map(([label,list])=>{
  let c=0,p=0,hasC=false,hasP=false,knownC=true,knownP=true;
  const coverage:ExpiryCoverage={rows:list.length,known:0,legacy:0,observedUsd:null,missingOi:0,missingForward:0};
  for(const r of list){
   const v=usd(r);if(r.legacyProvenance)coverage.legacy++;
   if(v!==null)coverage.known++;
   else if(!finite(r.oi)||r.oi<0)coverage.missingOi++;
   else coverage.missingForward++;
   if(r.kind===1){hasC=true;if(v===null)knownC=false;else c+=v;}
   else{hasP=true;if(v===null)knownP=false;else p+=v;}
  }
  coverage.observedUsd=coverage.known ? c+p : null;
  const oiUsd=universeComplete&&knownC&&knownP?c+p:null;
  const fwds=list.map(r=>r.fwd).filter(positive).sort((a,b)=>a-b);
  return {label,expTs:list[0].expTs,dte:(list[0].expTs-now)/DAY_MS,oiUsd,
   callUsd:universeComplete&&hasC&&knownC?c:null,putUsd:universeComplete&&hasP&&knownP?p:null,coverage,
   share:positive(total)&&finite(oiUsd)?oiUsd/total:null,pcr:universeComplete&&hasC&&hasP&&knownC&&knownP&&c>0?p/c:null,
   maxPain:universeComplete&&hasC&&hasP?maxPain(list):null,fwd:fwds[Math.floor(fwds.length/2)]??0};
 }).sort((a,b)=>a.expTs-b.expTs);
 const topStrikes=positive(total)?[...byStrike.values()].filter(s=>s.totalUsd>0).sort((a,b)=>b.totalUsd-a.totalUsd).slice(0,nStrikes).map(s=>({...s,share:s.totalUsd/total})):[];
 return {rows:rows.length,known,totalUsd:total,expiries:expiries.slice(0,nExpiries),
  within7d:positive(total)?expiries.filter(e=>e.dte<=7).reduce((s,e)=>s+(e.share??0),0):null,topStrikes,
  topShare:positive(total)?topStrikes.reduce((s,x)=>s+x.share,0):null};
}
