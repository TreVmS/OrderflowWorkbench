import type {Sample} from "./calculate";
type Push=(row:Sample)=>number;
type Pick=(name:string)=>number;
type Factory=()=>Push;

function atr(n:number,key:string):Factory{
 return ()=>{let last=NaN,count=0,value=0;
  return row=>{
   const prev=last;last=row.close;
   if(!Number.isFinite(prev))return NaN;
   const tr=Math.max(row.high,prev)-Math.min(row.low,prev);
   if(++count<=n){value+=tr;if(count===n)value/=n;}else value+=(tr-value)/n;
   return count<n?NaN:key==="atr"?value:key==="atr_normalized_14"?value/row.close:(row.close-prev)/value;
  };
 };
}
function rsi(n:number,smooth:number):Factory{
 return ()=>{let last=NaN,count=0,gain=0,loss=0,sum=0,valid=0;
  const ring:number[]=[];
  return row=>{
   const d=row.close-last;last=row.close;
   if(!Number.isFinite(d))return NaN;
   if(++count<=n){gain+=Math.max(d,0)/n;loss+=Math.max(-d,0)/n;}
   else{gain+=(Math.max(d,0)-gain)/n;loss+=(Math.max(-d,0)-loss)/n;}
   if(count<n)return NaN;
   // No up *or* down movement has no defined ratio. One-sided moves are
   // valid 0/100; a flat start must not look like a fully overbought market.
   const score=gain+loss>0?100*gain/(gain+loss):NaN;
   ring.push(score);if(Number.isFinite(score)){sum+=score;valid++;}
   if(ring.length>smooth){const removed=ring.shift()!;if(Number.isFinite(removed)){sum-=removed;valid--;}}
   return valid===smooth?sum/smooth:NaN;
  };
 };
}
function convergence(fast:number,slow:number,signal:number,key:string):Factory{
 return ()=>{let a=NaN,b=NaN,s=0,count=0;return row=>{
  const c=row.close;
  if(!count)a=b=c;
  else{a+=(c-a)*2/(fast+1);b+=(c-b)*2/(slow+1);}
  const line=a-b;s+=(line-s)*2/(signal+1);
  // Keep the published warm-up across all three MACD lines.
  return ++count<slow+signal?NaN:key==="macd"?line:key==="macd_signal"?s:line-s;
 };};
}
function parabolic():Factory{
 return ()=>{let prev:Sample|undefined,older:Sample|undefined,up=false,acc=.02,extreme=NaN,value=NaN;
  return row=>{
   if(!prev){prev=row;return NaN;}
   if(!older){up=row.close>prev.close;extreme=up?prev.high:prev.low;value=up?prev.low:prev.high;older=prev;}
   value+=acc*(extreme-value);
   value=up?Math.min(value,prev.low,older.low):Math.max(value,prev.high,older.high);
   if(up?row.low<value:row.high>value){value=extreme;up=!up;extreme=up?row.high:row.low;acc=.02;}
   else if(up?row.high>extreme:row.low<extreme){extreme=up?row.high:row.low;acc=Math.min(.2,acc+.02);}
   older=prev;prev=row;return value;
  };
 };
}
/** Recurrences operate over the entire contiguous run, not separately
 * re-seeded in a sliding 120-candle calculation window. O(rows) work.
 * Missing time or a missing required value starts a fresh warm-up. */
export function recursiveStudy(key:string,source:Sample[],step:number,pick:Pick){
 let factory:Factory;
 const highLow=key==="parabolic_sar"||["atr","atr_normalized_14","atr_distance"].includes(key);
 if(key==="parabolic_sar")factory=parabolic();
 else if(highLow)factory=atr(pick("length"),key);
 else if(key==="rsi")factory=rsi(pick("length"),pick("smooth"));
 else if(["macd","macd_signal","macd_histogram"].includes(key)){
  const fast=pick("fast"),slow=pick("slow"),signal=pick("signal");
  factory=slow>fast&&Number.isFinite(signal)?convergence(fast,slow,signal,key):()=>()=>NaN;
 }else return null;
 let last=NaN,push:Push;
 return source.map(row=>{
  if(row.t-last!==step)push=factory();
  const valid=Number.isFinite(row.close)&&(!highLow||Number.isFinite(row.high)&&Number.isFinite(row.low)&&row.high>=row.low);
  if(!valid){last=NaN;return {ts_open:new Date(row.t).toISOString(),value:null};}
  last=row.t;const v=push(row);
  return {ts_open:new Date(row.t).toISOString(),value:Number.isFinite(v)?v:null};
 });
}
