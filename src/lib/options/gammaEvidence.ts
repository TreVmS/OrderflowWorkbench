import type {ChainRow} from './analytics';
import type {OptionsChainSnapshot} from './liveState';
import {finite,nonnegative,positive} from './observations';
import {quoteAge,validTime} from './quoteQuality';

// Keep the evidence for a failed read separate from any previously admitted chain.
export const GAMMA_INPUTS = ['fwd','iv','oi','gamma','delta','vega','theta'] as const;
export type GammaInput = typeof GAMMA_INPUTS[number];
export const GAMMA_INPUT_SLOT = {fwd:11,iv:3,oi:10,gamma:7,delta:6,vega:8,theta:9} as const;
export type GammaFieldEvidence = {input:GammaInput; usable:number; ambiguous:number; unavailable:number};
export type GammaExpiryEvidence = {label:string;time:number;rows:number;complete:number;fresh:number;forward:number|null;observedForward:number;iv:number|null;observedIv:number};
export type GammaEvidence = {
  underlying:string; version:number; time:number; checked:number; ttl:number; expected:number; received:number;
  initialized:number; state:string; eligible:number; fresh:number; ageVerified:boolean; legacyOnly:boolean;
  fields:GammaFieldEvidence[]; expiries:GammaExpiryEvidence[];
};
function observed(row:ChainRow,key:GammaInput):boolean {
  const n=row[key];
  switch(key){case 'fwd':case 'iv':return positive(n);case 'oi':case 'gamma':return nonnegative(n);
    case 'delta':return finite(n)&&Math.abs(n)<=1;default:return finite(n);}
}
function median(xs:number[]):number|null {
  if(!xs.length)return null;xs.sort((a,b)=>a-b);const m=xs.length>>>1;
  return xs.length%2 ? xs[m] : xs[m-1]/2+xs[m]/2;
}
/** Each field and expiry is counted from this one, identity-checked response. A row can fail
 * several fields. Medians are descriptive observations, never a partial desk exposure. */
export function inspectGammaInputs(rows:readonly ChainRow[],snap:OptionsChainSnapshot,checked:number):GammaEvidence {
  const fields:GammaFieldEvidence[]=GAMMA_INPUTS.map(input=>({input,usable:0,ambiguous:0,unavailable:0}));
  type Group={label:string;time:number;rows:number;complete:number;fresh:number;fwds:number[];ivs:number[]};
  const groups=new Map<number,Group>();
  let eligible=0,fresh=0,ambiguousOnly=true;
  const ttl=snap.staleThresholdSeconds;
  const ageVerified=positive(ttl)&&validTime(checked)&&quoteAge(snap.lastUpdate,checked,ttl)==='fresh';
  for(const row of rows){
    let g=groups.get(row.expTs);
    if(!g) {g={label:row.exp,time:row.expTs,rows:0,complete:0,fresh:0,fwds:[],ivs:[]};groups.set(row.expTs,g);}
    g.rows++;
    const isFresh=positive(ttl)&&quoteAge(row.ts,checked,ttl)==='fresh';
    if(isFresh){fresh++;g.fresh++;}
    if(snap.stateStatus==="READY"&&ageVerified&&isFresh){if(positive(row.fwd))g.fwds.push(row.fwd);if(positive(row.iv))g.ivs.push(row.iv);}
    let ok=true;
    for(const f of fields){
      if(observed(row,f.input))f.usable++;
      else {ok=false;if((row.ambiguousInputMask??0)&(1<<GAMMA_INPUT_SLOT[f.input]))f.ambiguous++;
        else{f.unavailable++;ambiguousOnly=false;}}
    }
    if(ok){eligible++;g.complete++;}
  }
  return {underlying:snap.underlying,version:snap.stateVersion,time:snap.lastUpdate,checked,ttl,
    expected:snap.expectedContracts,received:rows.length,initialized:snap.initializedContracts,state:snap.stateStatus,
    eligible,fresh,ageVerified,legacyOnly:eligible<rows.length && ambiguousOnly,fields,
    expiries:[...groups.values()].sort((a,b)=>a.time-b.time).map(g=>({label:g.label,time:g.time,rows:g.rows,
      complete:g.complete,fresh:g.fresh,forward:median(g.fwds),observedForward:g.fwds.length,iv:median(g.ivs),observedIv:g.ivs.length}))};
}
