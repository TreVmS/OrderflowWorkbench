import type {LiquidationPageResult,RawLiquidationRow} from "@/lib/server/liquidationPages";
export const hours=[1,4,12,24] as const;
export type WindowHours=typeof hours[number];
export const HOUR=3600000;
export type Side="long"|"short"|"unknown";
export type Event={time:number;venue:string;side:Side;price:number;usd:number;qty:number};
export type Totals={long:number;short:number;unknown:number;sum:number;count:number};
export type WindowTotal=Totals & {venues:Record<string,Totals>};
export type EventReport={symbol:string;end:number;start:number;complete:boolean;rejected:number;windows:Record<WindowHours,WindowTotal>};
export type RequestState="pending"|"ready"|"failed"|"refused";
export type ReportRead={symbol:string;report?:EventReport;request:RequestState};
export type ReadStatus="pending"|"unavailable"|"refused"|"stale"|"partial"|"checked";
const stamp=(x:unknown)=>typeof x==="string"&&/(?:Z|[+-]\d{2}:?\d{2})$/i.test(x)?Date.parse(x):NaN;

export class LiquidationReadError extends Error{
 constructor(readonly status:number){super("Events unavailable");}
}
export function readRequest(q:{isError:boolean;isPending:boolean;error?:unknown}):RequestState{
 if(q.isError)return q.error instanceof LiquidationReadError&&(q.error.status===401||q.error.status===403)?"refused":"failed";
 return q.isPending?"pending":"ready";
}
export const coverageLabel:Record<ReadStatus,string>={
 pending:"Reading…", unavailable:"Unavailable", refused:"Access refused", stale:"Previous read", partial:"Partial read", checked:"Checked",
};
export function readCoverage(r:EventReport|undefined,h:WindowHours,now:number,request:RequestState):ReadStatus{
 if(request==="refused")return "refused";
 if(request==="failed")return "unavailable";
 if(!r)return request==="pending"?"pending":"unavailable";
 if(now<r.end-30_000||now-r.end>3*60_000)return "stale";
 return r.complete&&r.end-r.start>=h*HOUR?"checked":"partial";
}
const reserved=new Set(["constructor","prototype","__proto__"]);
export function position(exchange:string,side:string,reported?:string):Side{
  if(reported!=null)return reported==="long"||reported==="short"?reported:"unknown";
  const raw=String(side).trim().toLowerCase();
  if(raw==="long"||raw==="short")return raw;
  if(!["buy","sell"].includes(raw))return "unknown";
  if(exchange==="bybit")return raw==="buy"?"long":"short";
  if(exchange==="okx"||exchange==="binance")return raw==="buy"?"short":"long";
  return "unknown";
}
export function event(row:RawLiquidationRow):Event|null{
  if(!row)return null;
  const venue=String(row.exchange??"").trim().toLowerCase();
  const time=stamp(row.ts),price=row.price,qty=row.quantity;
  if(!/^[a-z][a-z0-9_-]{1,24}$/.test(venue)||reserved.has(venue)||!Number.isFinite(time)||
     !Number.isFinite(price)||!Number.isFinite(qty)||!(price>0&&qty>0)||!Number.isFinite(price*qty))return null;
  return {time,venue,side:position(venue,row.side,row.position_side),price,qty,usd:price*qty};
}
export const emptyTotals=():Totals=>({long:0,short:0,unknown:0,sum:0,count:0});
export const add=(a:Totals,b:Totals)=>{for(const k of ["long","short","unknown","sum","count"] as const)a[k]+=b[k];return a;};
function accumulate(t:Totals,p:Event){t[p.side]+=p.usd;t.sum+=p.usd;t.count++;}
export function report(symbol:string,result:LiquidationPageResult){
  const start=stamp(result?.meta?.since),end=stamp(result?.meta?.until);
  if(!Number.isFinite(start)||!(end>start)||!Array.isArray(result?.data))throw Error("Missing liquidation range.");
  const windows=Object.fromEntries(hours.map(h=>[h,{...emptyTotals(),venues:{}}])) as EventReport["windows"];
  const events:Event[]=[];
  let rejected=0;
  for(const row of result.data){
   const p=event(row);
   if(!p){rejected++;continue;}
   if(p.time<=start||p.time>end)continue;
   events.push(p);
   for(const h of hours){
     if(p.time<=end-h*HOUR)continue;
     const w=windows[h];
     accumulate(w,p);
     accumulate(w.venues[p.venue]??=emptyTotals(),p);
   }
  }
  const summary:EventReport={symbol,start,end,windows,rejected,complete:result.meta.complete===true&&rejected===0};
  return {summary,events};
}

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const positiveOrZero=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
function validTotals(v:unknown):v is Totals{
 if(!record(v)||!positiveOrZero(v.long)||!positiveOrZero(v.short)||!positiveOrZero(v.unknown)||!positiveOrZero(v.sum)||!positiveOrZero(v.count)||!Number.isSafeInteger(v.count))return false;
 const split=v.long+v.short+v.unknown;
 return Number.isFinite(split)&&Math.abs(split-v.sum)<=1e-8*Math.max(1,split,v.sum)&&(v.count!==0||v.sum===0);
}
/** Current compact format must prove both the contract and every window.
 * Do not interpret an incomplete cached summary or a transport error as zero. */
export function validSummary(v:unknown,symbol:string):v is EventReport{
 if(!record(v)||v.symbol!==symbol||typeof v.complete!=="boolean"||!positiveOrZero(v.rejected)||!Number.isSafeInteger(v.rejected)||
    (v.complete&&v.rejected!==0)||!positiveOrZero(v.start)||!positiveOrZero(v.end)||v.end<=v.start||!record(v.windows))return false;
 const ws=v.windows;
 return hours.every(h=>{
   const w=ws[h];if(!record(w)||!record(w.venues))return false;
   const items=Object.entries(w.venues);if(!validTotals(w))return false;
   const totals=emptyTotals();for(const [venue,v] of items){
    if(!/^[a-z][a-z0-9_-]{1,24}$/.test(venue)||reserved.has(venue)||!validTotals(v))return false;
    add(totals,v);
   }
   return totals.count===w.count&&(["long","short","unknown","sum"] as const).every(k=>
     Number.isFinite(totals[k])&&Math.abs(totals[k]-w[k])<=1e-8*Math.max(1,w[k],totals[k]));
 });
}
export function readScope(covered:number,expected:number,pending:boolean){
 if(!covered)return {kind:pending?"loading":"unavailable",label:pending?"Reading reported events…":"No complete read",known:false} as const;
 return {kind:covered===expected?"complete":"partial",label:covered===expected?"All "+covered+" checked":"Subtotal · "+covered+"/"+expected+" checked",known:true} as const;
}
export function reportedUsd(value:number,known:boolean){
 return !known?"—":value===0?"$0":compactUsd(value);
}
export function basket(reads:ReportRead[],h:WindowHours,venue:string,now:number){
 const total=emptyTotals(),byVenue=new Map<string,Totals>();
 let full=0,late=0,failed=0;
 const rows=reads.map(({symbol,report:r,request})=>{
   const resolved=r?.symbol===symbol?r:undefined;
   const status=readCoverage(resolved,h,now,request);
   if(status==="stale")late++;
   if(status==="unavailable"||status==="refused")failed++;
   const complete=status==="checked",w=resolved?.windows[h];
   // Rankings and subtotals must never consume the last value of a failed
   // refetch. Preserve the row and its distinct read state.
   const value=complete&&w?(venue==="all"?w:w.venues[venue]??emptyTotals()):emptyTotals();
   if(complete&&w){
     full++;add(total,value);
     for(const [key,v] of Object.entries(w.venues)){
       if(!byVenue.has(key))byVenue.set(key,emptyTotals());
       add(byVenue.get(key)!,v);
     }
   }
   return {symbol,value,complete,status,report:resolved};
 });
 rows.sort((a,b)=>Number(b.complete)-Number(a.complete)||b.value.sum-a.value.sum);
 return {total,rows,full,late,failed,byVenue};
}

export function tapeEvents(events:Event[],start:number,end:number,venue:string,side:string,min:number,latest:boolean){
 return events.filter(v=>(venue==="all"||v.venue===venue)&&v.time>start&&v.time<=end&&
   (side==="all"||v.side===side)&&v.usd>=min)
   .sort((a,b)=>latest?b.time-a.time:b.usd-a.usd||b.time-a.time);
}
export function buckets(events:Event[],start:number,end:number,step:number,close:Map<number,number>){
 const first=Math.floor(start/step)*step;
 if(!(step>0&&end>start)||(end-first)/step>500)return [];
 // The source window is (start,end], but candle buckets start exactly
 // on UTC edges. An execution *at* an aligned end is not a last-second
 // print of the previous candle. Keep its true slot even when it is a dot.
 const atEnd=end%step===0&&events.some(e=>e.time===end);
 const list=Array.from({length:Math.ceil((end-first)/step)+Number(atEnd)},(_,i)=>{
  const at=first+i*step,observedFrom=Math.max(start,at),observedTo=Math.min(end,at+step);
  return {...emptyTotals(),at,observedFrom,observedTo,partial:observedTo-observedFrom<step,price:at+step<=end?close.get(at)??null:null};
 });
 for(const p of events){
   if(p.time<=start||p.time>end)continue;
   const i=Math.min(list.length-1,Math.floor((p.time-first)/step));
   if(i>=0)accumulate(list[i],p);
 }
 return list;
}
export function compactUsd(v:number){
 if(!Number.isFinite(v)||v<=0)return "—";
 if(v<.01)return "<$0.01";
 if(v>=1e9)return "$"+(v/1e9).toFixed(2)+"B";
 if(v>=1e6)return "$"+(v/1e6).toFixed(2)+"M";
 if(v>=1000)return "$"+(v/1000).toFixed(1)+"K";
 return "$"+v.toFixed(v<100?2:0);
}
