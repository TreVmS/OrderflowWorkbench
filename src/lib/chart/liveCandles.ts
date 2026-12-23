import type {NativeCandle} from "./nativeMath";

/** [exchangeTsMs, price, baseQty] of one trade print. */
export type LiveTrade=[number,number,number];
type Bucket={open:number;high:number;low:number;close:number;closeAt:number;volume:number};

/**
 * Keeps the newest candle moving tick by tick between history refreshes, the way the footprint's
 * live bar does. History stays the source of truth for every bar it has; trades only extend the
 * newest bar (high, low, close, and volume printed after the last refresh) and open the next one
 * when its time comes. A venue calendar day/week inherits the origin of its own history.
 */
export class LiveCandles{
 private server:NativeCandle[]=[];
 private refreshedAt=0;
 private calendarPhase:number|null=null;
 private buckets=new Map<number,Bucket>();
 private cache:NativeCandle[]|null=null;
 version=0;
 /** Changes only when a trade inserts a new time slot or history is replaced. */
 calendarVersion=0;
 constructor(readonly interval:number){}
 bucketOf(ts:number){const phase=this.calendarPhase??0;return Math.floor((ts-phase)/this.interval)*this.interval+phase;}
 setServer(candles:NativeCandle[],refreshedAt=Date.now()){
  this.server=candles;this.refreshedAt=refreshedAt;this.cache=null;this.version++;this.calendarVersion++;
  const last=candles.at(-1)?.at??-Infinity;
  if(this.interval>=86_400_000&&Number.isFinite(last)){
   const phase=((last%this.interval)+this.interval)%this.interval;
   if(phase!==this.calendarPhase){this.buckets.clear();this.calendarPhase=phase;}
  }
  const openBucket=this.bucketOf(refreshedAt);
  // The new history snapshot owns every closed interval, including explicit holes.
  for(const [at,b] of this.buckets){if(at<last||at<openBucket)this.buckets.delete(at);else if(at===last)b.volume=0;}
 }
 /** Returns true when the newest candles changed. */
 add(trades:LiveTrade[]):boolean{
  if(this.interval>=86_400_000&&this.calendarPhase===null)return false;
  const last=this.server.at(-1)?.at??-Infinity, openBucket=this.bucketOf(this.refreshedAt);let changed=false;
  for(const [ts,price,qty] of trades){
   if(!Number.isFinite(ts)||!Number.isFinite(price)||!(price>0)||!Number.isFinite(qty))continue;
   const at=this.bucketOf(ts);if(at<last||at<openBucket)continue;
   const b=this.buckets.get(at);
   // History already holds the volume of its newest bar up to the refresh; a bar it lacks counts every print.
   const counted=at>last||ts>=this.refreshedAt?Math.max(0,qty):0;
   if(!b){this.buckets.set(at,{open:price,high:price,low:price,close:price,closeAt:ts,volume:counted});this.calendarVersion++;}
   else{if(price>b.high)b.high=price;if(price<b.low)b.low=price;if(ts>=b.closeAt){b.close=price;b.closeAt=ts;}b.volume+=counted;}
   changed=true;
  }
  if(changed){this.cache=null;this.version++;}
  // Bound memory: a stalled history refresh must not grow buckets without end.
  if(this.buckets.size>64)for(const at of [...this.buckets.keys()].sort((a,b)=>a-b).slice(0,this.buckets.size-64))this.buckets.delete(at);
  return changed;
 }
 candles():NativeCandle[]{
  if(this.cache)return this.cache;
  if(!this.buckets.size)return this.cache=this.server;
  const out=this.server.slice(),tail=out.at(-1);
  for(const at of [...this.buckets.keys()].sort((a,b)=>a-b)){
   const b=this.buckets.get(at)!;
   if(tail&&at===tail.at){out[out.length-1]={...tail,high:Math.max(tail.high??b.high,b.high),low:Math.min(tail.low??b.low,b.low),close:b.close,volume:(tail.volume??0)+b.volume};}
   else if(!tail||at>tail.at){const prev=out.at(-1),open=prev?.close!=null&&prev.at===at-this.interval?prev.close:b.open;out.push({at,open,high:Math.max(b.high,open),low:Math.min(b.low,open),close:b.close,volume:b.volume});}
  }
  return this.cache=out;
 }
 lastTradeAt(){let t=0;for(const b of this.buckets.values())t=Math.max(t,b.closeAt);return t;}
}

/** Bar length of a chart timeframe; null for calendar months, whose bars are not fixed-length. */
export function timeframeMs(tf:string):number|null{
 const m=/^(\d+)(m|h|d|w)$/.exec(tf.trim());if(!m)return null;
 const n=Number(m[1]),unit={m:60_000,h:3_600_000,d:86_400_000,w:604_800_000}[m[2] as "m"|"h"|"d"|"w"];
 return n>0?n*unit:null;
}
