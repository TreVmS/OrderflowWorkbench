import {matchesContract} from '@/lib/options/confirmedChain';
import type {ChainRow} from '@/lib/options/analytics';
import {finite,positive,nonnegative} from '@/lib/options/observations';
import {quoteAge} from '@/lib/options/quoteQuality';
import type {SurfaceModel} from './kinds';
export type ObservedKind='iv'|'gamma'|'delta';
export type ObservedSide='call'|'put';
export type GreekRequest={underlying:string;kind:ObservedKind;side:ObservedSide;family?:string};
export type OptionGridReceipt={time:number;version:number;ttl:number;status:string};
export type ObservedModel=SurfaceModel & {schema:'observed-options/1'; observedOnly:true;side:ObservedSide;family:string;sourceTime:number;sourceVersion:number;
 families:string[];known:number;listed:number;observations:({symbol:string;ts:number}|null)[][]};
const MAX_ROWS=24000,MAX_CELLS=32768;
const familyOf=(sym:string)=>sym.split('-',1)[0];
/** The chosen settlement family is part of the coordinate system, including for IV smiles. */
export function surfaceFamily(rows:readonly ChainRow[],underlying:string,requested:string|undefined,now:number) {
 const active=rows.filter(r=>r.expTs>now);
 if(active.length>MAX_ROWS||active.some(r=>!matchesContract(r,underlying)))return {family:requested??underlying,families:[] as string[],rows:[] as ChainRow[],valid:false};
 const families=[...new Set(active.map(r=>familyOf(r.sym)))].sort();
 const family=requested??(families.includes(underlying)?underlying:families[0]??underlying);
 return {family,families,rows:active.filter(r=>familyOf(r.sym)===family),valid:true};
}
/** A memoized view changes on real freshness/expiry crossings, never the next rounded minute.
 * The selected quote set at the returned time is identical to that at now. */
export function surfaceClock(rows:readonly Pick<ChainRow,'ts'|'expTs'>[],snapshot:number,ttl:number,now:number) {
 if(!(ttl>0)||!Number.isFinite(now)||!Number.isFinite(snapshot)||snapshot<=0||snapshot>now)return now;
 let asOf=snapshot;for(const r of rows){
   if(r.ts<=now&&r.ts>asOf)asOf=r.ts;
   const until=r.ts+ttl*1000;if(r.ts>0&&until<=now&&until>asOf)asOf=until;
   if(r.expTs<=now&&r.expTs>asOf)asOf=r.expTs;
 }
 return asOf;
}

/** Grid of one quoted side and one contract family. No wings, fills, forward interpolation
 * or conversion of a missing observation to numeric zero. All views share the same grid. */
export function observedOptions(rows:readonly ChainRow[],req:GreekRequest,snap:OptionGridReceipt,now:number):ObservedModel {
 const {underlying,kind,side}=req;
 const base={kind, xTitle:'Strike',yTitle:'Expiry (UTC)',zTitle:kind==='iv'?'Mark IV (%)':kind==='gamma'?'Gamma (Δ per USD)':'Delta',
   schema:'observed-options/1',observedOnly:true,sourceTime:snap.time,sourceVersion:snap.version,side} as const;
 const empty=(note:string,family=req.family??underlying,families:string[]=[]):ObservedModel=>({...base,family,families,known:0,listed:0,x:[],y:[],z:[],observations:[],note});
 if(rows.length>MAX_ROWS)return empty('Too many input rows for this view.');
 if(snap.status!=='READY'||!Number.isSafeInteger(snap.version)||snap.version<=0||!positive(snap.ttl)||quoteAge(snap.time,now,snap.ttl)!=='fresh')return empty('A fresh versioned option chain is required.');
 const selection=surfaceFamily(rows,underlying,req.family,now);
 if(!selection.valid)return empty('Inconsistent option contract identity.');
 const signed=side==='call'?1:-1;const {family,families}=selection;
 const selected=selection.rows.filter(r=>r.kind===signed);
 // Do not silently substitute another side/family or another expiry when a selection disappears.
 if(!selected.length)return empty('No active contracts for the selected side and family.',family,families);
 const strikes=[...new Set(selected.map(r=>r.strike))].sort((a,b)=>a-b), labels=new Map(selected.map(r=>[r.expTs,r.exp]));
 const expiries=[...labels.keys()].sort((a,b)=>a-b);
 if(strikes.length*expiries.length>MAX_CELLS)return empty('This strike/expiry grid exceeds the display budget.',family,families);
 const cols=new Map(strikes.map((k,c)=>[k,c])), rowsByTime=new Map(expiries.map((k,r)=>[k,r]));
 const z=expiries.map(()=>strikes.map(()=>null as number|null)),observations:ObservedModel['observations']=expiries.map(()=>strikes.map(()=>null));
 const seen=new Set<number>();let known=0;
 for(const row of selected){const i=rowsByTime.get(row.expTs)!,j=cols.get(row.strike)!,key=i*strikes.length+j;
   if(seen.has(key)){if(z[i][j]!==null)known--;z[i][j]=null;observations[i][j]=null;continue;}seen.add(key);
   const v=row[kind];if(!finite(v)||quoteAge(row.ts,now,snap.ttl)!=='fresh')continue;
   if(kind==='gamma'&&!nonnegative(v)||kind==='delta'&&(signed===1?(v<0||v>1):(v>0||v< -1))||kind==='iv'&&!positive(v))continue;
   z[i][j]=v;observations[i][j]={symbol:row.sym,ts:row.ts};known++;
 }
 return {...base,family,families,x:strikes.map(String),y:expiries.map(t=>labels.get(t)!),z,observations,known,listed:seen.size,
   note:'One fresh contract per cell. Unlisted, stale, unreported and ambiguous legacy values are gaps; no interpolation.'};
}
