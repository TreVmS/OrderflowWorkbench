import {niceStep} from "./sessionProfile";

/**
 * Volume by price ("side volume") for a time range, built from candles the chart already holds:
 * each bar's volume is spread over the price range it traded, in proportion to how much of that
 * range falls in each row. Up and down volume follow the bar's direction (close ≥ open), the way
 * the common fixed-range/visible-range profiles split it. Nothing is stored: a profile is computed
 * when it is drawn.
 */
export type ProfileCandle={at:number;open?:number;high?:number;low?:number;close?:number;volume?:number};
export type ProfileRow={lo:number;hi:number;up:number;down:number};
export type RangeProfile={rows:ProfileRow[];step:number;poc:number|null;vah:number|null;val:number|null;total:number;maxRow:number;bars:number;from:number;to:number};

export const EMPTY_PROFILE:RangeProfile={rows:[],step:0,poc:null,vah:null,val:null,total:0,maxRow:0,bars:0,from:0,to:0};
const MAX_ROWS=4000;

type Usable=ProfileCandle&{high:number;low:number;volume:number};
const usable=(c:ProfileCandle):c is Usable=>Number.isFinite(c.at)&&typeof c.high==="number"&&typeof c.low==="number"&&typeof c.volume==="number"&&Number.isFinite(c.high)&&Number.isFinite(c.low)&&c.high>=c.low&&c.low>0&&c.volume>0;

/** Candles whose open time lies in [from, to]; `rows` sets the target resolution, `step` overrides it. */
export function profileFromCandles(candles:ProfileCandle[],from:number,to:number,opts:{rows?:number;step?:number;valueAreaPct?:number}={}):RangeProfile{
 const lo=Math.min(from,to),hi=Math.max(from,to);
 const picked:Usable[]=[];let min=Infinity,max=-Infinity;
 for(const c of candles){if(c.at<lo||c.at>hi||!usable(c))continue;picked.push(c);if(c.low<min)min=c.low;if(c.high>max)max=c.high;}
 if(!picked.length)return {...EMPTY_PROFILE,from:lo,to:hi};
 let step=opts.step&&opts.step>0?opts.step:niceStep((max-min||max*.001)/Math.max(4,opts.rows??80));
 if((max-min)/step>MAX_ROWS)step=niceStep((max-min)/MAX_ROWS);
 const base=Math.floor(min/step)*step,count=Math.max(1,Math.floor((max-base)/step)+1);
 const up=new Float64Array(count),down=new Float64Array(count);
 for(const c of picked){
  const side=(c.close??c.open??0)>=(c.open??c.close??0)?up:down;
  const a=Math.min(count-1,Math.max(0,Math.floor((c.low-base)/step))),b=Math.min(count-1,Math.max(0,Math.floor((c.high-base)/step)));
  if(a===b||c.high===c.low){side[a]+=c.volume;continue;}
  const span=c.high-c.low;
  for(let i=a;i<=b;i++){const rowLo=base+i*step,share=(Math.min(c.high,rowLo+step)-Math.max(c.low,rowLo))/span;if(share>0)side[i]+=c.volume*share;}
 }
 const rows:ProfileRow[]=[];let total=0,maxRow=0,pocIndex=0;
 for(let i=0;i<count;i++){const v=up[i]+down[i];rows.push({lo:base+i*step,hi:base+(i+1)*step,up:up[i],down:down[i]});total+=v;if(v>maxRow){maxRow=v;pocIndex=i;}}
 const [vaLo,vaHi]=valueAreaRows(rows,pocIndex,opts.valueAreaPct??.7);
 return {rows,step,poc:rows[pocIndex].lo+step/2,val:rows[vaLo].lo,vah:rows[vaHi].hi,total,maxRow,bars:picked.length,from:lo,to:hi};
}

/** Grow from the POC towards the heavier neighbouring row until the share of volume is reached. */
export function valueAreaRows(rows:ProfileRow[],poc:number,pct:number):[number,number]{
 const vol=(i:number)=>i>=0&&i<rows.length?rows[i].up+rows[i].down:-1;
 const total=rows.reduce((s,r)=>s+r.up+r.down,0),target=total*Math.min(1,Math.max(0,pct));
 let lo=poc,hi=poc,acc=vol(poc);
 while(acc<target&&(lo>0||hi<rows.length-1)){const below=vol(lo-1),above=vol(hi+1);if(above>=below){hi++;acc+=Math.max(0,above);}else{lo--;acc+=Math.max(0,below);}}
 return [lo,hi];
}

/** Screen height of one profile row, never below `min` px. */
export function rowPixels(p:RangeProfile,y:(price:number)=>number,min=3){const r=p.rows[0];return r?Math.max(min,Math.abs(y(r.lo)-y(r.hi))):min;}

/** Rows merged into screen bands `rowPx` tall so a profile reads the same at every zoom. */
export function pixelRows(p:RangeProfile,y:(price:number)=>number,rowPx:number,top:number,bottom:number):{y0:number;y1:number;up:number;down:number;poc:boolean;inValue:boolean}[]{
 const px=Math.max(1,rowPx),first=p.rows[0];
 const inPoc=(r:ProfileRow)=>p.poc!=null&&p.poc>=r.lo&&p.poc<r.hi,inValue=(r:ProfileRow)=>p.val!=null&&p.vah!=null&&r.lo>=p.val-1e-12&&r.hi<=p.vah+1e-12;
 // Rows already at least a band tall keep their own edges, so they line up with the price grid.
 if(first&&Math.abs(y(first.lo)-y(first.hi))>=px-1e-9)return p.rows.filter(r=>r.up+r.down>0).map(r=>{const a=y(r.lo),b=y(r.hi);return {y0:Math.min(a,b),y1:Math.max(a,b),up:r.up,down:r.down,poc:inPoc(r),inValue:inValue(r)};}).filter(r=>r.y1>=top&&r.y0<=bottom).sort((a,b)=>a.y0-b.y0);
 const bands=new Map<number,{up:number;down:number;poc:boolean;inValue:boolean}>();
 for(const r of p.rows){
  if(r.up+r.down<=0)continue;
  const mid=(y(r.lo)+y(r.hi))/2;if(mid<top||mid>bottom)continue;
  const key=Math.floor((mid-top)/px),band=bands.get(key)??{up:0,down:0,poc:false,inValue:false};
  band.up+=r.up;band.down+=r.down;
  if(inPoc(r))band.poc=true;
  if(inValue(r))band.inValue=true;
  bands.set(key,band);
 }
 return [...bands].sort((a,b)=>a[0]-b[0]).map(([k,v])=>({y0:top+k*px,y1:top+(k+1)*px,...v}));
}

export type VwapPoint={at:number;vwap:number;upper:number;lower:number};

/** VWAP from the bar that contains `anchor`, with ±1 volume-weighted standard deviation. */
export function anchoredVwap(candles:ProfileCandle[],anchor:number,until=Infinity):VwapPoint[]{
 const out:VwapPoint[]=[];let pv=0,pv2=0,v=0;
 const start=candles.findIndex((c,i)=>c.at>=anchor||(candles[i+1]?.at??Infinity)>anchor);
 if(start<0)return out;
 for(let i=start;i<candles.length;i++){
  const c=candles[i];if(c.at>until)break;if(!usable(c))continue;
  const tp=(c.high+c.low+(c.close??(c.high+c.low)/2))/3;
  pv+=tp*c.volume;pv2+=tp*tp*c.volume;v+=c.volume;
  const vwap=pv/v,sd=Math.sqrt(Math.max(0,pv2/v-vwap*vwap));
  out.push({at:c.at,vwap,upper:vwap+sd,lower:vwap-sd});
 }
 return out;
}
