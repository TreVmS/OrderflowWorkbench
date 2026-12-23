/** Compact option rows travel only between the local adapter and its bundled views.
 * V2 makes unavailable measurements JSON null, not numeric zero. A 14–17-cell
 * legacy row remains readable: old adapters could not distinguish a zero from
 * a default in slots 3..12. Never upgrade an ambiguous historical zero to a
 * confirmed observation. Numeric getters should not coerce null to 0.
 */
import {optionPremiumBase} from "./premium";
import type {OptKind, WireChainRow} from "./analytics";
type Raw=Record<string,unknown>;
export type Observation=number|null;

export const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
export const positive=(v:unknown):v is number=>finite(v)&&v>0;
export const nonnegative=(v:unknown):v is number=>finite(v)&&v>=0;
export function observedNumber(value:unknown):Observation{
 if(typeof value!=="number" && !(typeof value==="string"&&value.trim()!==""))return null;
 const n=typeof value==="number"?value:Number(value);return finite(n)?n:null;
}
const money=(v:Observation,forward:Observation,sym:string,ccy:unknown):Observation=>
 nonnegative(v)?optionPremiumBase(v,forward??0,sym,ccy):null;
const validDelta=(n:number)=>Math.abs(n)<=1;
const all=(_n:number)=>true;
export const WIRE_V2=2 as const;
export const WIRE_LEGACY_PATCH=3 as const; // ambiguous old zeros already converted to null; provenance retained
type WireIndex=3|4|5|6|7|8|9|10|11|12;
export function wireObservation(row:WireChainRow,idx:WireIndex):Observation{
 const value=row[idx];if(!finite(value))return null;
 if((idx===3||idx===4||idx===5||idx===7||idx===10||idx===12)&&value<0)return null;
 if(idx===6&&Math.abs(value)>1||idx===11&&value<=0)return null;
 return row[17]==null&&value===0?null:value;
}
function read(o:Raw,keys:readonly string[],validate:(v:number)=>boolean,fallback:Observation):Observation{
 let sent=false;
 for(const key of keys){if(!Object.prototype.hasOwnProperty.call(o,key))continue;sent=true;
  const n=observedNumber(o[key]);if(n!==null&&validate(n))return n;
 }
 // Explicit null invalidates this observed field; an omitted field is an unchanged delta patch.
 return sent?null:fallback;
}
const has=(o:Raw,key:string):boolean=>Object.prototype.hasOwnProperty.call(o,key);
/** Feed's normalized base quantity has precedence for both inverse and linear options.
 * A declared non-base unit is not a base amount, even in a delta. Omitted measures
 * retain the prior observation; a reported unavailable normalization must not do so.
 * The older Deribit adapter's unlabelled open_interest is its native base quantity. */
export function baseOpenInterest(changes:Raw,previous:Observation,nonBaseUnit=false):Observation {
 if(has(changes,"open_interest_base")) return read(changes,["open_interest_base"],nonnegative,null);
 if(has(changes,"open_interest_unit") ? changes.open_interest_unit!=="base" : nonBaseUnit && has(changes,"open_interest")) return null;
 return read(changes,["open_interest"],nonnegative,previous);
}
export function optionWireRow(changes:Raw,symbol:string,kind:OptKind,strike:number,previous?:WireChainRow,nonBaseUnit=false):WireChainRow{
 const prev=(i:WireIndex)=>previous?wireObservation(previous,i):null;
 const get=(keys:readonly string[],idx:WireIndex,test:(n:number)=>boolean=all)=>read(changes,keys,test,prev(idx));
 const fwd=get(["underlying_price","forward_price"],11,positive);
 const quote=(key:string,last:Observation)=>Object.prototype.hasOwnProperty.call(changes,key)?
   money(observedNumber(changes[key]),fwd,symbol,changes.quote_currency):last;
 const t=read(changes,["exchange_timestamp","received_timestamp"],positive,previous?.[13]??null);
 return [symbol,strike,kind,
  get(["mark_iv","implied_volatility"],3,nonnegative),get(["bid_iv","bid_implied_volatility"],4,nonnegative),get(["ask_iv","ask_implied_volatility"],5,nonnegative),
  get(["delta"],6,validDelta),get(["gamma"],7,nonnegative),get(["vega"],8),get(["theta"],9),baseOpenInterest(changes,prev(10),nonBaseUnit),
  fwd,quote("mark_price",prev(12)),t??0,quote("bid",previous?.[14]??null),quote("ask",previous?.[15]??null),
  read(changes,["volume"],nonnegative,previous?.[16]??null),previous&&previous[17]!==WIRE_V2?WIRE_LEGACY_PATCH:WIRE_V2];
}

export type CoverageSum={amount:number;known:number;rows:number};
export const sumBucket=():CoverageSum=>({amount:0,known:0,rows:0});
export function addTo(b:CoverageSum,value:Observation):void{
 b.rows++;if(finite(value)){b.known++;b.amount+=value;}
}
export const measuredTotal=(b:CoverageSum):Observation=>b.rows>0&&b.known===b.rows?b.amount:null;
export function strictSum(values:readonly Observation[]):Observation{
 const b=sumBucket();for(const n of values)addTo(b,n);return measuredTotal(b);
}
export function observedFieldCounts(rows:readonly import("./analytics").ChainRow[]){
 const c={rows:rows.length,iv:0,oi:0,delta:0,mark:0,legacy:0};
 for(const r of rows){for(const k of ["iv","oi","delta","mark"] as const)if(finite(r[k]))c[k]++;if(r.legacyProvenance)c.legacy++;}
 return c;
}
export function sortedOi(a:Observation,b:Observation):number{return a===null?b===null?0:1:b===null?-1:b-a;}
export function matchesOi(o:Observation,min:number):boolean{return min<=0 || (nonnegative(o)&&o>=min);}
