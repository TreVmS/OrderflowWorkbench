import { parseExpiry, type Expiry, type OptTrade } from "./analytics";
import { quoteAge } from "./quoteQuality";

export type TapeScope = { range: number; maxDte: number; expiryTimes: ReadonlySet<number> };
export type TapeSource = { underlying: string; state: "loading"|"ready"|"retained"|"unavailable"; rejected: number };
export const openTapeScope: TapeScope = {range:0,maxDte:0,expiryTimes:new Set()};
export function tapeScope(range:number, maxDte:number, labels:readonly string[]): TapeScope {
  return {range, maxDte, expiryTimes:new Set(labels.map(parseExpiry).filter((t):t is number=>t!==null))};
}
export function tapeExpiries(trades:readonly OptTrade[], chosen:readonly string[]): Expiry[] {
  const values = new Map(trades.map(t=>[t.exp,t.expTs]));
  // Preserve selections even if today's chain dropped the expiry or the loaded tape is empty.
  for(const label of chosen){const ts=parseExpiry(label);if(ts!==null)values.set(label,ts);}
  return [...values].sort((a,b)=>a[1]-b[1]).map(([label,ts])=>({label,ts,dte:0}));
}
export function scopeReason(t:OptTrade,s:TapeScope):"match"|"outside"|"unobservable" {
  if(s.expiryTimes.size&&!s.expiryTimes.has(t.expTs))return "outside";
  let unknown=false;
  if(s.maxDte>0){
    if(t.timeSource!=="exchange")unknown=true;
    else if(t.expTs<t.ts || t.expTs-t.ts>s.maxDte*86_400_000)return "outside";
  }
  if(s.range>0){
    if(t.index===null)unknown=true;
    else if(Math.abs(t.strike-t.index)>s.range*t.index)return "outside"; // avoid a floating ratio at the 10% boundary
  }
  return unknown?"unobservable":"match";
}
export function applyTapeScope(trades:readonly OptTrade[],s:TapeScope) {
  const matches:OptTrade[]=[];let outside=0,unobservable=0;
  for(const t of trades){const r=scopeReason(t,s);if(r==="match")matches.push(t);else if(r==="outside")outside++;else unobservable++;}
  return {matches,outside,unobservable};
}
export function liveTapeDelta(row:{ts:number;expTs:number;delta:number|null}|undefined,now:number,ttl:number):number|undefined {
  return row && row.expTs>now && quoteAge(row.ts,now,ttl)==="fresh" && row.delta!==null && Number.isFinite(row.delta) && Math.abs(row.delta)<=1 ? row.delta : undefined;
}
