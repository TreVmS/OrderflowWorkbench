import type {Sample} from "./calculate";

const DAY=86_400_000;
export const isFullUtcVwap=(key:string)=>key==="utc_session_vwap"||key==="utc_session_vwap_distance";
export const isSessionStep=(step:number)=>Number.isInteger(step)&&step>0&&step<=DAY&&DAY%step===0;

/** Candle HLC3 × base volume, not trade-by-trade VWAP. Do not silently
 * re-anchor to the first downloaded candle, to a hole, or to the last 120.
 * A later backfill/recalculation can restore the entire day's series. */
export function fullUtcVwap(source:Sample[],step:number,distance:boolean){
 let day=NaN,last=NaN,anchored=false,quantity=0,weighted=0;
 const allowed=isSessionStep(step);
 return source.map(row=>{
   const d=Math.floor(row.t/DAY);
   if(day!==d){
     day=d;anchored=allowed&&row.t===d*DAY;quantity=0;weighted=0;
   }else if(row.t-last!==step)anchored=false;
   last=row.t;
   if(!Number.isFinite(row.high)||!Number.isFinite(row.low)||!Number.isFinite(row.close)||
      row.low<=0||row.low>row.close||row.close>row.high||!Number.isFinite(row.volume)||row.volume<0)anchored=false;
   if(anchored){
     quantity+=row.volume;weighted+=(row.high+row.low+row.close)/3*row.volume;
   }
   const v=anchored&&quantity>0?weighted/quantity:NaN;
   const val=distance?10_000*(row.close/v-1):v;
   return {ts_open:new Date(row.t).toISOString(),value:Number.isFinite(val)?val:null};
 });
}
