import { DOM_BOOK_FUTURE_SKEW_MS, DOM_BOOK_MAX_AGE_MS } from "./dom";
import type { VenueInfo, WireBook, WireLevel } from "./wire";

export const DEPTH_PAGE_ROWS = 20;
const good = ([price,size]: WireLevel) => Number.isFinite(price) && price>0 && Number.isFinite(size) && size>0;
function range(levels: readonly WireLevel[]) {
  let count=0,min=Infinity,max=-Infinity,qty=0;
  for(const row of levels) if(good(row)){ count++;min=Math.min(min,row[0]);max=Math.max(max,row[0]);qty+=row[1]; }
  return {count,min:count?min:null,max:count?max:null,qty:count?qty:null};
}
export function venueObservation(venue:VenueInfo, frame:WireBook|undefined, enabled:boolean, now:number) {
  const age=frame && Number.isFinite(frame.ts)?now-frame.ts:null;
  const bids=frame?range(frame.bids):null,asks=frame?range(frame.asks):null;
  const status=!enabled?"off":!frame?"waiting":frame.observedIssue?frame.observedIssue:frame.depth?.scope==="waiting"?(frame.depth.reason??"resync"):
    age==null||age < -DOM_BOOK_FUTURE_SKEW_MS?"clock":age>DOM_BOOK_MAX_AGE_MS?"stale":
    !bids?.count && !asks?.count?"empty":"current";
  return {venue,frame,age,bids,asks,status,enabled};
}
export type VenueObservation=ReturnType<typeof venueObservation>;
function bucket(p:number,step:number,side:"bids"|"asks") {
  if(!(step>0)||!Number.isFinite(step)) return p;
  const r=p/step;
  // Restrict the tolerance to a handful of machine ulps, not a fraction of a tick.
  const nearest=Math.round(r);
  const fixed=Math.abs(r-nearest)<=Math.min(.000001,8*Number.EPSILON*Math.max(1,Math.abs(r)))?nearest:r;
  return Number(((side==="bids"?Math.floor(fixed):Math.ceil(fixed))*step).toPrecision(15));
}
export type PriceRow={price:number;qty:number;notional:number;cumulativeQty:number;cumulativeNotional:number;levels:number;venues:number};
export function livePriceRows(observed:readonly VenueObservation[],step:number){
  function collect(side:"bids"|"asks"){
    const m=new Map<number,{price:number;qty:number;notional:number;levels:number;seen:Set<string>}>();
    for(const v of observed){
      if(v.status!=="current" || !v.frame)continue;
      for(const level of v.frame[side]){
        if(!good(level))continue;
        const p=bucket(level[0],step,side);
        const row=m.get(p)??{price:p,qty:0,notional:0,levels:0,seen:new Set<string>()};
        row.qty+=level[1];row.notional+=level[0]*level[1];row.levels++;row.seen.add(v.venue.exchange);m.set(p,row);
      }
    }
    let cumulativeQty=0,cumulativeNotional=0;
    return [...m.values()].sort((a,b)=>side==="bids"?b.price-a.price:a.price-b.price).map(({seen,...r}):PriceRow=>{
      cumulativeQty+=r.qty;cumulativeNotional+=r.notional;return {...r,venues:seen.size,cumulativeQty,cumulativeNotional};
    });
  }
  return {bids:collect("bids"),asks:collect("asks")};
}
export const pageCount=(b:number,a:number)=>Math.max(1,Math.ceil(Math.max(b,a)/DEPTH_PAGE_ROWS));
export function nearestDepthPage(bids:readonly PriceRow[],asks:readonly PriceRow[],price:number):number|null {
  if(!Number.isFinite(price)||price<=0)return null;
  let index=-1,distance=Infinity;
  for(const side of [bids,asks]) for(let i=0;i<side.length;i++){
    const d=Math.abs(side[i].price-price);if(d<distance){index=i;distance=d;}
  }
  return index<0?null:Math.floor(index/DEPTH_PAGE_ROWS);
}
/** Midpoint is quoted only for an uncrossed two-sided book; one-sided bounds are useful anchors but not a mid. */
export function observedAnchor(bestBid:number|null,bestAsk:number|null) {
  const bid=bestBid!=null && Number.isFinite(bestBid) && bestBid>0?bestBid:null;
  const ask=bestAsk!=null && Number.isFinite(bestAsk) && bestAsk>0?bestAsk:null;
  return bid!=null && ask!=null?(bid+ask)/2:bid??ask;
}
