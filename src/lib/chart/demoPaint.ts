import type {OhlcvBar} from "@/lib/customMetrics/compute";
import {computeCustomMetric} from "@/lib/customMetrics/compute";
import {customMetricDef, mergeCustomParams} from "@/lib/customMetrics/schema";
import {DEMO_BAR_STEP_MS} from "./demoMarket";

/**
 * Canvas painting for the indicator demo in the guide cards. Pure functions over a 2D context so
 * the animation loop stays a thin component and the series logic can be tested.
 */
export const DEMO_COLORS={bg:"#05080d",grid:"#101722",axis:"#5d6b80",up:"#2677fe",down:"#f0465a",ghost:"#2a3446",cursor:"#e5b66b",zone:"rgba(38,119,254,0.07)",level:"#3b4a62",text:"#c9d4e4"};

/** Bars kept on screen; the rest before them is warm-up. */
export const DEMO_VISIBLE=220;
export const DEMO_TOTAL=420;
/** Long windows are cut for the demo, which has a few hundred bars. */
export const DEMO_MAX_WINDOW=150;

export function demoParams(metricId:string,params?:Record<string,number>|null):Record<string,number>{
 const def=customMetricDef(metricId);if(!def)return {...(params??{})};
 const merged=mergeCustomParams(def,params);
 for(const p of def.params)if(p.type==="int"&&merged[p.key]>DEMO_MAX_WINDOW&&p.key!=="x")merged[p.key]=DEMO_MAX_WINDOW;
 return merged;
}

/** Proxy shapes for metrics the browser cannot compute (catalog and model outputs). */
export type DemoProxy="volume"|"cvd"|"prob"|"liq"|"oi";

export function demoSeries(source:string,bars:OhlcvBar[],params?:Record<string,number>|null):Array<number|null>{
 // The real indicator reads registered liquidation prints; the demo shows the same shape from candles.
 if(source==="custom.liquidations")return demoSeries("liq",bars);
 // On-chain flows come from Feed; the demo shows a signed flow shape (outflow on rallies) from candles.
 if(source==="custom.onchain")return bars.map((b,i)=>{const r=Math.log((b.close??1)/(bars[i-1]?.close??b.close??1));return -r*4e4+Math.sin(i/5)*120;});
 if(source.startsWith("custom."))return computeCustomMetric(source,demoParams(source,params),bars,DEMO_BAR_STEP_MS).map(p=>p.value);
 const vol=bars.map(b=>b.volume??0),signed=bars.map(b=>((b.close??0)>=(b.open??0)?1:-1)*(b.volume??0));
 switch(source as DemoProxy){
  case "volume":return vol;
  case "liq":return bars.map((b,i)=>{const r=Math.abs(Math.log((b.close??1)/(bars[i-1]?.close??b.close??1)));return r>.008?r*1e5:r*8e3;});
  case "cvd":{let s=0;return signed.map(v=>(s+=v));}
  case "oi":{let s=5e4;return signed.map((v,i)=>(s+=v*.4+(i%9===0?600:0)));}
  case "prob":{const out:Array<number|null>=[];let e=0;for(let i=0;i<bars.length;i++){const r=Math.log((bars[i].close??1)/(bars[i-1]?.close??bars[i].close??1));e=e*.93+r*.07;out.push(1/(1+Math.exp(-e*900)));}return out;}
  default:return computeCustomMetric("custom.log_return_x",{x:12},bars).map(p=>p.value);
 }
}

export type DemoFrame={
 bars:OhlcvBar[];values:Array<number|null>;
 /** 0..1 of the visible bars already drawn. */
 progress:number;
 color:string;kind:"line"|"histogram";overlay:boolean;
 levels:number[];bounds?:[number,number];fill:boolean;width:number;dash:number[];
};

export type DemoEvent={index:number;side:"up"|"down"};

/** Bars where the line leaves the outer levels (or crosses the only level). */
export function demoEvents(values:Array<number|null>,levels:number[]):DemoEvent[]{
 if(!levels.length)return [];
 const hi=Math.max(...levels),lo=Math.min(...levels),single=levels.length===1,out:DemoEvent[]=[];
 let prev:number|null=null;
 for(let i=0;i<values.length;i++){const v=values[i];if(v==null){prev=null;continue;}
  if(prev!=null){
   if(single){if(prev<hi&&v>=hi)out.push({index:i,side:"up"});else if(prev>hi&&v<=hi)out.push({index:i,side:"down"});}
   else{if(prev<hi&&v>=hi)out.push({index:i,side:"down"});else if(prev>lo&&v<=lo)out.push({index:i,side:"up"});}
  }
  prev=v;}
 return out;
}

function domain(vals:number[],pad=.08):[number,number]{let lo=Infinity,hi=-Infinity;for(const v of vals)if(Number.isFinite(v)){if(v<lo)lo=v;if(v>hi)hi=v;}if(!Number.isFinite(lo))return [0,1];if(hi-lo<1e-12){hi+=1;lo-=1;}const p=(hi-lo)*pad;return [lo-p,hi+p];}

const fmt=(v:number)=>{const a=Math.abs(v);return a>=1e5?`${(v/1e3).toFixed(0)}K`:a>=100?v.toFixed(0):a>=1?v.toFixed(1):v.toFixed(2);};

export function paintIndicatorDemo(ctx:CanvasRenderingContext2D,w:number,h:number,f:DemoFrame){
 const C=DEMO_COLORS;ctx.clearRect(0,0,w,h);ctx.fillStyle=C.bg;ctx.fillRect(0,0,w,h);
 const n=f.bars.length,start=Math.max(0,n-DEMO_VISIBLE),bars=f.bars.slice(start),vals=f.values.slice(start),m=bars.length;
 if(!m)return;
 const right=34,pw=w-right,priceH=f.overlay?h-14:Math.round(h*.56),paneTop=priceH+6,paneH=h-paneTop-12;
 const step=pw/m,bw=Math.max(1,step*.62),x=(i:number)=>(i+.5)*step;
 const reveal=Math.max(0,Math.min(m-1,Math.floor(f.progress*(m-1))));
 // Grid.
 ctx.strokeStyle=C.grid;ctx.lineWidth=1;for(let k=1;k<5;k++){const gx=Math.round(pw*k/5)+.5;ctx.beginPath();ctx.moveTo(gx,0);ctx.lineTo(gx,h);ctx.stroke();}
 // Price.
 const prices:number[]=[];for(const b of bars)prices.push(b.high??NaN,b.low??NaN);
 if(f.overlay)for(const v of vals)if(v!=null)prices.push(v);
 const [plo,phi]=domain(prices),py=(v:number)=>18+(1-(v-plo)/(phi-plo))*(priceH-22);
 for(let i=0;i<m;i++){const b=bars[i],o=b.open??0,c=b.close??0,up=c>=o,shown=i<=reveal;
  ctx.globalAlpha=shown?1:.28;ctx.strokeStyle=ctx.fillStyle=up?C.up:C.down;
  ctx.beginPath();ctx.moveTo(x(i),py(b.high??c));ctx.lineTo(x(i),py(b.low??c));ctx.stroke();
  const top=py(Math.max(o,c)),bot=py(Math.min(o,c));ctx.fillRect(x(i)-bw/2,top,bw,Math.max(1,bot-top));}
 ctx.globalAlpha=1;
 // Indicator.
 const finite=vals.filter((v):v is number=>v!=null&&Number.isFinite(v));
 const [vlo,vhi]=f.overlay?[plo,phi]:f.bounds??domain([...finite,...f.levels],.12);
 const top=f.overlay?18:paneTop,height=f.overlay?priceH-22:paneH;
 const vy=(v:number)=>top+(1-(v-vlo)/(vhi-vlo))*height;
 if(!f.overlay){ctx.strokeStyle=C.grid;ctx.strokeRect(.5,paneTop-.5,pw-1,paneH+1);}
 if(f.levels.length){
  const hi=Math.max(...f.levels),lo=Math.min(...f.levels);
  if(f.fill&&f.levels.length>1){ctx.fillStyle=C.zone;ctx.fillRect(0,vy(hi),pw,vy(lo)-vy(hi));}
  ctx.setLineDash([3,4]);ctx.strokeStyle=C.level;for(const l of f.levels){const ly=Math.round(vy(l))+.5;ctx.beginPath();ctx.moveTo(0,ly);ctx.lineTo(pw,ly);ctx.stroke();}ctx.setLineDash([]);
  ctx.fillStyle=C.axis;ctx.font="9px ui-monospace, SFMono-Regular, monospace";ctx.textAlign="left";for(const l of f.levels)ctx.fillText(fmt(l),pw+4,vy(l)+3);
 }
 ctx.strokeStyle=ctx.fillStyle=f.color;ctx.lineWidth=f.width;ctx.setLineDash(f.dash);
 if(f.kind==="histogram"&&!f.overlay){const zero=vy(Math.max(vlo,Math.min(vhi,0)));for(let i=0;i<=reveal;i++){const v=vals[i];if(v==null)continue;ctx.globalAlpha=.8;ctx.fillStyle=v>=0?f.color:C.down;ctx.fillRect(x(i)-bw/2,Math.min(zero,vy(v)),bw,Math.max(1,Math.abs(zero-vy(v))));}ctx.globalAlpha=1;}
 else{ctx.beginPath();let pen=false;for(let i=0;i<=reveal;i++){const v=vals[i];if(v==null){pen=false;continue;}if(pen)ctx.lineTo(x(i),vy(v));else{ctx.moveTo(x(i),vy(v));pen=true;}}ctx.stroke();}
 ctx.setLineDash([]);ctx.lineWidth=1;
 // Signals: where the line leaves the outer levels, marked on the price as well.
 for(const e of demoEvents(vals,f.levels)){if(e.index>reveal)continue;const b=bars[e.index],ex=x(e.index),age=reveal-e.index,glow=Math.max(0,1-age/40);
  ctx.fillStyle=e.side==="up"?C.up:C.down;const yy=e.side==="up"?py(b.low??0)+9:py(b.high??0)-9;
  ctx.beginPath();if(e.side==="up"){ctx.moveTo(ex,yy-4);ctx.lineTo(ex-4,yy+3);ctx.lineTo(ex+4,yy+3);}else{ctx.moveTo(ex,yy+4);ctx.lineTo(ex-4,yy-3);ctx.lineTo(ex+4,yy-3);}ctx.closePath();ctx.fill();
  if(glow>0){ctx.globalAlpha=glow*.5;ctx.beginPath();ctx.arc(ex,yy,9*(1.4-glow*.4),0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}
  const v=vals[e.index];if(v!=null&&!f.overlay){ctx.beginPath();ctx.arc(ex,vy(v),2.5,0,Math.PI*2);ctx.fill();}}
 // Cursor.
 const cx=x(reveal);ctx.strokeStyle=C.cursor;ctx.globalAlpha=.55;ctx.setLineDash([2,3]);ctx.beginPath();ctx.moveTo(cx,0);ctx.lineTo(cx,h-10);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
 const cv=vals[reveal];if(cv!=null){const yy=vy(cv);ctx.fillStyle=f.color;ctx.beginPath();ctx.arc(cx,yy,3.2,0,Math.PI*2);ctx.fill();ctx.fillStyle=C.bg;ctx.fillRect(pw+1,yy-7,right-1,14);ctx.fillStyle=f.color;ctx.font="9px ui-monospace, SFMono-Regular, monospace";ctx.textAlign="left";ctx.fillText(fmt(cv),pw+4,yy+3);}
}
