export type NativePoint = { at: number; value: number | null };
export type NativeCandle = { at: number; open?: number; high?: number; low?: number; close?: number; volume?: number };
export type NativeRange = { from: number; to: number };
export type NativeTool =
  | "move" | "crosshair" | "dot" | "remover"
  | "trendline" | "ray" | "infoline" | "extendedline" | "trendangle" | "horizontal" | "horizontalray" | "vertical" | "crossline" | "arrow" | "parallelchannel" | "regression"
  | "fibonacci" | "fibextension" | "fibchannel" | "fibfan" | "fibtime"
  | "abcd" | "xabcd" | "trianglepattern" | "elliott"
  | "longposition" | "shortposition" | "daterange" | "pricerange" | "datepricerange" | "anchoredvwap" | "fixedrangevp"
  | "pen" | "highlighter" | "rectangle" | "circle" | "ellipse" | "triangle" | "polyline"
  | "text" | "pricenote" | "callout" | "flag" | "arrowup" | "arrowdown"
  | "measure" | "zoom";
export type UTCTimestamp = number;
export type Time = number | string | { year: number; month: number; day: number };

export function cleanPoints(points: NativePoint[]): NativePoint[] {
  const byTime = new Map<number, number | null>();
  for (const p of points) if (Number.isFinite(p.at)) {
    byTime.set(p.at, p.value != null && Number.isFinite(p.value) ? p.value : null);
  }
  return [...byTime].sort((a,b)=>a[0]-b[0]).map(([at,value])=>({at,value}));
}
export function validCandle(p: NativeCandle): p is NativeCandle & {open:number;high:number;low:number;close:number} {
  const {open,high,low,close}=p;
  return [p.at,open,high,low,close].every(v=>typeof v==='number'&&Number.isFinite(v))
    && high! >= Math.max(open!,close!,low!) && low! <= Math.min(open!,close!,high!);
}
export function lowerBound(values: number[], target: number): number {
  let lo=0,hi=values.length;while(lo<hi){const mid=(lo+hi)>>>1;if(values[mid]<target)lo=mid+1;else hi=mid;}return lo;
}
export function sampleStep(values: number[]): number {
  const gaps=values.slice(1).map((v,i)=>v-values[i]).filter(v=>v>0).sort((a,b)=>a-b);
  return gaps.length?gaps[Math.floor(gaps.length/2)]:300000;
}
export function zoomRange(range: NativeRange, anchor: number, factor: number, minimum: number, maximum: number): NativeRange {
  const current=Math.max(1,range.to-range.from);
  const span=Math.min(Math.max(minimum,maximum),Math.max(minimum,current*(Number.isFinite(factor)&&factor>0?factor:1)));
  const ratio=Math.min(1,Math.max(0,(anchor-range.from)/current));
  return {from:anchor-span*ratio,to:anchor+span*(1-ratio)};
}
export function numericDomain(values: number[], includeZero=false): [number,number] {
  let lo=Infinity,hi=-Infinity;
  for(const value of values) if(Number.isFinite(value)){lo=Math.min(lo,value);hi=Math.max(hi,value);}
  if(!Number.isFinite(lo))return [0,1];
  if(includeZero){lo=Math.min(0,lo);hi=Math.max(0,hi);}
  const pad=hi===lo?Math.max(Math.abs(lo)*.02,.001):(hi-lo)*.08;
  return [lo-pad,hi+pad];
}
export function niceTicks(lo:number,hi:number,count=5): number[] {
  const rough=(hi-lo)/Math.max(2,count),power=10**Math.floor(Math.log10(rough));
  if(!Number.isFinite(power)||power<=0)return [];
  const ratio=rough/power,step=(ratio<=1?1:ratio<=2?2:ratio<=5?5:10)*power;
  const values:number[]=[];for(let i=Math.ceil(lo/step),end=Math.floor(hi/step);i<=end&&values.length<30;i++)values.push(i*step);
  return values;
}

/** Pixel distance to a finite segment, including a single-point drawing. */
export function segmentDistance(px:number,py:number,ax:number,ay:number,bx:number,by:number):number{
 const dx=bx-ax,dy=by-ay,length=dx*dx+dy*dy;
 const t=length?Math.min(1,Math.max(0,((px-ax)*dx+(py-ay)*dy)/length)):0;
 return Math.hypot(px-(ax+t*dx),py-(ay+t*dy));
}

/**
 * Move a visible range sideways without changing its width (x0→x1 keeps x1−x0).
 * The view may run past the data by `margin` ms on each side and no further, so a pan
 * or a trackpad swipe cannot fling the chart into empty space.
 */
export function panRange(range: NativeRange, delta: number, first: number, last: number, margin: number): NativeRange {
  const span = range.to - range.from;
  if (!Number.isFinite(delta) || !Number.isFinite(span) || span <= 0) return range;
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) return { from: range.from + delta, to: range.to + delta };
  const lo = first - margin, hi = last + margin;
  if (span >= hi - lo) return range;
  const from = Math.min(hi - span, Math.max(lo, range.from + delta));
  return { from, to: from + span };
}
