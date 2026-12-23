"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import type {NativeTool} from "@/lib/chart/nativeMath";
import {TOOLS} from "@/lib/chart/drawingTools";
import {drawNativeDrawing,type DrawingAnchor} from "@/lib/chart/nativeDrawing";
import {profileFromCandles,type ProfileCandle} from "@/lib/chart/volumeProfile";
import {TOOL_GUIDES} from "@/lib/chart/toolGuide";
import {demoBars} from "@/lib/chart/demoMarket";
import {DEMO_COLORS} from "@/lib/chart/demoPaint";
import {useReducedMotion} from "./useReducedMotion";

const MOVE_MS=700,CLICK_MS=220,HOLD_MS=1800,FADE_MS=450;
const CURSOR="M0 0 0 13 3.4 9.8 5.8 15 8 14 5.7 8.9 10 8.9Z";

type Scene={candles:ProfileCandle[];anchors:DrawingAnchor[];lo:number;hi:number;from:number;to:number};

function scene(tool:NativeTool):Scene{
 const bars=demoBars("swing",90,11,2.4),candles:ProfileCandle[]=bars.map(b=>({at:Date.parse(b.ts_open!),open:b.open!,high:b.high!,low:b.low!,close:b.close!,volume:b.volume!}));
 let lo=Infinity,hi=-Infinity;for(const c of candles){lo=Math.min(lo,c.low!);hi=Math.max(hi,c.high!);}const pad=(hi-lo)*.12;lo-=pad;hi+=pad;
 const from=candles[0].at,to=candles.at(-1)!.at;
 // "h"/"l" land on the swing high or low near that time, the way a trader would click it.
 const extreme=(i:number,v:"h"|"l")=>{let best=i;for(let j=Math.max(0,i-6);j<=Math.min(candles.length-1,i+6);j++){if(v==="h"?candles[j].high!>candles[best].high!:candles[j].low!<candles[best].low!)best=j;}return best;};
 const anchors=TOOL_GUIDES[tool].demo.map(([t,v])=>{let i=Math.round(t*(candles.length-1));if(v==="h"||v==="l")i=extreme(i,v);const c=candles[i];return {at:c.at,value:v==="h"?c.high!:v==="l"?c.low!:lo+v*(hi-lo)};});
 return {candles,anchors,lo,hi,from,to};
}

/** Where the demo is at time t: placed anchors, the cursor and whether it is clicking. */
function timeline(tool:NativeTool,s:Scene,t:number){
 const n=s.anchors.length,freehand=TOOLS[tool].points===-1,start={at:s.from+(s.to-s.from)*.92,value:s.lo+(s.hi-s.lo)*.12};
 const total=n*(MOVE_MS+CLICK_MS),k=Math.min(n,Math.floor(t/(MOVE_MS+CLICK_MS))),local=t-k*(MOVE_MS+CLICK_MS);
 if(t>=total)return {placed:s.anchors,cursor:s.anchors.at(-1)!,click:0,done:Math.min(1,(t-total)/HOLD_MS),fade:Math.max(0,(t-total-HOLD_MS)/FADE_MS)};
 const prev=k===0?start:s.anchors[k-1],next=s.anchors[k],u=Math.min(1,local/MOVE_MS),e=u<.5?2*u*u:1-Math.pow(-2*u+2,2)/2;
 const cursor={at:prev.at+(next.at-prev.at)*e,value:prev.value+(next.value-prev.value)*e};
 const click=local>MOVE_MS?1-(local-MOVE_MS)/CLICK_MS:0;
 const placed=s.anchors.slice(0,k+(local>MOVE_MS?1:0));
 // Freehand draws while the button is held, so the path follows the cursor between anchors.
 return {placed:freehand&&k>0?[...s.anchors.slice(0,k),cursor]:placed,cursor,click,done:0,fade:0};
}

/** Animated demo of one drawing tool: a cursor places the anchors on a synthetic chart. */
export default function ToolDemo({tool,ru,height=170}:{tool:NativeTool;ru:boolean;height?:number}){
 const canvas=useRef<HTMLCanvasElement>(null),host=useRef<HTMLDivElement>(null),reduced=useReducedMotion();
 const s=useMemo(()=>scene(tool),[tool]);
 const [playing,setPlaying]=useState(true);
 const cycle=s.anchors.length*(MOVE_MS+CLICK_MS)+HOLD_MS+FADE_MS;
 const clock=useRef(0);
 useEffect(()=>{clock.current=0;},[tool]);
 useEffect(()=>{if(reduced){setPlaying(false);clock.current=cycle-FADE_MS-1;}},[reduced,cycle]);
 useEffect(()=>{
  const paint=()=>{const c=canvas.current,el=host.current;if(!c||!el)return;const w=el.clientWidth||300,h=height,dpr=Math.min(2,window.devicePixelRatio||1);
   if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);c.style.width=`${w}px`;c.style.height=`${h}px`;}
   const ctx=c.getContext("2d");if(!ctx)return;ctx.setTransform(dpr,0,0,dpr,0,0);const C=DEMO_COLORS;ctx.fillStyle=C.bg;ctx.fillRect(0,0,w,h);
   const pw=w,x=(at:number)=>8+(at-s.from)/(s.to-s.from)*(pw-16),y=(v:number)=>(1-(v-s.lo)/(s.hi-s.lo))*h,bw=Math.max(1,(pw-16)/s.candles.length*.6);
   ctx.strokeStyle=C.grid;for(let k=1;k<4;k++){const gy=Math.round(h*k/4)+.5;ctx.beginPath();ctx.moveTo(0,gy);ctx.lineTo(w,gy);ctx.stroke();}
   for(const c of s.candles){const up=c.close!>=c.open!;ctx.strokeStyle=ctx.fillStyle=up?C.up:C.down;ctx.globalAlpha=.75;ctx.beginPath();ctx.moveTo(x(c.at),y(c.high!));ctx.lineTo(x(c.at),y(c.low!));ctx.stroke();const t=y(Math.max(c.open!,c.close!)),b=y(Math.min(c.open!,c.close!));ctx.fillRect(x(c.at)-bw/2,t,bw,Math.max(1,b-t));}
   ctx.globalAlpha=1;
   const st=timeline(tool,s,clock.current),spec=TOOLS[tool],guide=TOOL_GUIDES[tool];
   ctx.globalAlpha=1-st.fade;
   const data={candles:s.candles,profile:(a:number,b:number,rows:number)=>profileFromCandles(s.candles,a,b,{rows}),interval:5*60_000};
   if(spec.points!==0){
    // While placing, the shape follows the cursor like the real chart does.
    const pts=st.done>0||spec.points===-1?st.placed:st.placed.length?[...st.placed,st.cursor]:[];
    const shown=tool==="remover"?[]:pts;
    if(shown.length)drawNativeDrawing(ctx,{tool,points:shown,color:tool==="highlighter"?"#e5b66b":"#8fbaff",text:guide.text},x,y,w,h,data);
    for(const p of st.placed){ctx.fillStyle="#f5f4f9";ctx.beginPath();ctx.arc(x(p.at),y(p.value),2.6,0,Math.PI*2);ctx.fill();}
   }else if(tool==="crosshair"){ctx.setLineDash([3,4]);ctx.strokeStyle="#788da9aa";ctx.beginPath();ctx.moveTo(x(st.cursor.at),0);ctx.lineTo(x(st.cursor.at),h);ctx.moveTo(0,y(st.cursor.value));ctx.lineTo(w,y(st.cursor.value));ctx.stroke();ctx.setLineDash([]);}
   else if(tool==="remover"){const a=s.anchors[0];if(st.placed.length===0){const d=(s.hi-s.lo)*.2;drawNativeDrawing(ctx,{tool:"trendline",points:[{at:s.candles[10].at,value:a.value-d},{at:s.candles[80].at,value:a.value+d}],color:"#8fbaff"},x,y,w,h,data);}}
   // Cursor sprite and click pulse.
   const cx=x(st.cursor.at),cy=y(st.cursor.value);
   if(st.click>0){ctx.strokeStyle=C.cursor;ctx.globalAlpha=(1-st.fade)*st.click;ctx.beginPath();ctx.arc(cx,cy,4+10*(1-st.click),0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1-st.fade;}
   if(tool==="dot"){ctx.fillStyle="#bbd0ee";ctx.beginPath();ctx.arc(cx,cy,2.5,0,Math.PI*2);ctx.fill();}
   else{ctx.save();ctx.translate(cx,cy);ctx.fillStyle="#f5f4f9";ctx.strokeStyle="#05080d";ctx.lineWidth=1;const p=new Path2D(CURSOR);ctx.fill(p);ctx.stroke(p);ctx.restore();}
   ctx.globalAlpha=1;
  };
  paint();
  if(!playing)return;let raf=0,last=performance.now();
  const tick=(t:number)=>{clock.current=(clock.current+Math.min(64,t-last))%cycle;last=t;paint();raf=requestAnimationFrame(tick);};
  raf=requestAnimationFrame(tick);return()=>cancelAnimationFrame(raf);
 },[tool,s,playing,cycle,height]);
 const label=`${TOOLS[tool][ru?"ru":"en"]}: ${TOOL_GUIDES[tool].how[ru?"ru":"en"]}`;
 return <div ref={host} className="relative overflow-hidden rounded border border-graphite-light bg-[#05080d]">
  <canvas ref={canvas} role="img" aria-label={label} className="block"/>
  <span className="pointer-events-none absolute left-2 top-1.5 rounded bg-black/50 px-1.5 py-0.5 text-ui-xs text-neon-pewter">{ru?"Демо":"Demo"}</span>
  <button type="button" onClick={()=>setPlaying(v=>!v)} aria-label={playing?(ru?"Пауза":"Pause"):(ru?"Играть":"Play")} className="absolute bottom-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-black/60 text-whiteout hover:border-neon-glow/50 hover:text-neon-glow">
   <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">{playing?<path d="M2 1.5H4V8.5H2ZM6 1.5H8V8.5H6Z" fill="currentColor"/>:<path d="M2.5 1.2 8.6 5 2.5 8.8Z" fill="currentColor"/>}</svg>
  </button>
 </div>;
}
