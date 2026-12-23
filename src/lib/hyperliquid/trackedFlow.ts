import type { HlHistoryRow } from './types';
import { niceTicks } from '@/lib/options/format';

/** Values are in USD, not prices or liquidation payouts. An absent/invalid observation is never zero. */
export type FlowSample = { time: number; cumulative: number | null; long: number | null; short: number | null };
export type DollarScale = { kind: 'absent' | 'zero' | 'range'; lo: number; hi: number; ticks: number[] };
export type FlowData = { rows: FlowSample[]; flowCount: number; gapAt: number | null; longCount: number; shortCount: number; left: DollarScale; right: DollarScale };
const fields={time:['ts','timestamp','time'],flow:['net_change','net_change_round','net_change_notional'],long:['arl3','at_risk_long_3'],short:['ars3','at_risk_short_3']} as const;
const fallback={time:0, flow:6, long:7, short:8} as const;
type Col=keyof typeof fallback;
function column(cols:readonly string[],k:Col):number {
 if(!cols.length)return fallback[k];
 const ids=cols.flatMap((x,i)=> typeof x==='string'&&(fields[k] as readonly string[]).includes(x.trim().toLowerCase())?[i]:[]);
 return ids.length===1?ids[0]:-1;
}
const finite=(n:unknown):number|null=>typeof n==='number'&&Number.isFinite(n)?n:null;
const positive=(n:unknown):number|null=>{const v=finite(n);return v!==null&&v>=0?v:null;};
function evidence(vals:readonly number[]):DollarScale {
 if(!vals.length)return {kind:'absent',lo:0,hi:0,ticks:[]};
 let lo=0,hi=0;for(const n of vals){lo=Math.min(lo,n);hi=Math.max(hi,n);}
 if(lo===0&&hi===0)return {kind:'zero',lo:0,hi:0,ticks:[0]};
 const ticks=niceTicks(lo,hi,4);return {kind:'range',lo,hi,ticks};
}
/** A duplicate timestamp may fill a missing field, but conflicting observed values are ambiguous. */
function merge(a:number|undefined|null,b:number|null):number|undefined|null {
 if(b===null||a===null)return a;if(a===undefined||a===b)return b;return null;
}
export function makeTrackedFlow(history:readonly HlHistoryRow[],cols:readonly string[]=[]):FlowData {
 const idx={time:column(cols,'time'),flow:column(cols,'flow'),long:column(cols,'long'),short:column(cols,'short')};
 const seen=new Map<number,{flow?:number|null;long?:number|null;short?:number|null}>();
 for(const row of history){if(!Array.isArray(row))continue;const sec=finite(row[idx.time]);if(sec===null||sec<0||!Number.isSafeInteger(sec*1000))continue;
   const t=sec*1000,v=seen.get(t)??{};v.flow=merge(v.flow,finite(row[idx.flow]));v.long=merge(v.long,positive(row[idx.long]));v.short=merge(v.short,positive(row[idx.short]));seen.set(t,v);
 }
 let sum=0,flowCount=0,longCount=0,shortCount=0,gapAt:number|null=null;const rows:FlowSample[]=[],left:number[]=[],right:number[]=[];
 for(const [time,v] of [...seen].sort((a,b)=>a[0]-b[0])){const f=v.flow??null,l=v.long??null,s=v.short??null;
  if(f!==null)flowCount++;if(f===null||!Number.isFinite(sum+f))gapAt??=time;else if(gapAt===null)sum+=f;
  const cumulative=gapAt===null?sum:null;if(cumulative!==null)left.push(cumulative);if(l!==null){longCount++;right.push(l);}if(s!==null){shortCount++;right.push(s);}
  rows.push({time,cumulative,long:l,short:s});
 }
 return {rows,flowCount,gapAt,longCount,shortCount,left:evidence(left),right:evidence(right)};
}
export const flowUsd=(v:number|null,sign=false):string=>{
 if(v===null||!Number.isFinite(v))return '—';if(v===0)return '$0';const a=Math.abs(v);
 const n=a<.001?a.toExponential(2).replace(/\.00e/,'e'):new Intl.NumberFormat('en-US',{notation:a>=1000?'compact':'standard',maximumSignificantDigits:4}).format(a);
 return `${v<0?'−':sign?'+':''}$${n}`;
};
export function ordinate(value:number,scale:DollarScale,top:number,bottom:number,atRisk=false){return scale.kind==='range'?bottom-(value-scale.lo)/(scale.hi-scale.lo)*(bottom-top):atRisk?bottom:(top+bottom)/2;}
export function segments(rows:readonly FlowSample[],key:'cumulative'|'long'|'short'){
 const out:([number,number][])[]=[];let group:[number,number][]=[];for(const row of rows){const v=row[key];if(v===null){if(group.length)out.push(group);group=[];}else group.push([row.time,v]);}if(group.length)out.push(group);return out;
}

/** Two adjacent plots must place the same observation in the same clock, independent of the computer. */
export function trackedAxisTime(time:number,withDay:boolean,ru:boolean):string {
 return new Intl.DateTimeFormat(ru?'ru-RU':'en-GB',{timeZone:'UTC',...(withDay?{day:'2-digit' as const,month:'short' as const}:{}),hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(time);
}
