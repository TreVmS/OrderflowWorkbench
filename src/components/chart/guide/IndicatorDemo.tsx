"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {demoBars,VWAP_DEMO_ANCHOR} from "@/lib/chart/demoMarket";
import {DEMO_TOTAL,demoSeries,paintIndicatorDemo} from "@/lib/chart/demoPaint";
import type {DemoScenario} from "@/lib/chart/indicatorGuide";
import {useReducedMotion} from "./useReducedMotion";

/** One play-through of the visible bars, then a short hold before the loop restarts. */
const PLAY_MS=7200,HOLD_MS=1600;

export type DemoSlider={label:string;min:number;max:number;step:number;value:number;onChange:(v:number)=>void};

type Props={
 source:string;scenario:DemoScenario;params?:Record<string,number>|null;
 color:string;kind:"line"|"histogram";overlay?:boolean;
 levels:number[];bounds?:[number,number];fill?:boolean;width?:number;dash?:number[];
 captions:string[];slider?:DemoSlider|null;ru:boolean;height?:number;
};

/**
 * Animated, scrubbable demo of an indicator on a synthetic market: the line draws bar by bar under
 * a cursor, levels and signals light up as it goes, and the caption walks through how to read it.
 */
export default function IndicatorDemo({source,scenario,params,color,kind,overlay=false,levels,bounds,fill=true,width=1.6,dash=[],captions,slider,ru,height=210}:Props){
 const canvas=useRef<HTMLCanvasElement>(null),host=useRef<HTMLDivElement>(null);
 const reduced=useReducedMotion();
 const [playing,setPlaying]=useState(true),[progress,setProgress]=useState(0);
 const session=source==="custom.vwap";
 const bars=useMemo(()=>demoBars(scenario,DEMO_TOTAL,undefined,undefined,session?VWAP_DEMO_ANCHOR:undefined),[scenario,session]);
 const values=useMemo(()=>demoSeries(source,bars,params),[source,bars,params]);
 const state=useRef({progress:0,clock:0});
 useEffect(()=>{if(reduced){setPlaying(false);state.current.progress=1;setProgress(1);}},[reduced]);

 const frame=useMemo(()=>({bars,values,color,kind,overlay,levels,bounds,fill,width,dash}),[bars,values,color,kind,overlay,levels,bounds,fill,width,dash]);
 const paint=(p:number)=>{const c=canvas.current,el=host.current;if(!c||!el)return;const w=el.clientWidth||320,dpr=Math.min(2,window.devicePixelRatio||1);
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(height*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(height*dpr);c.style.width=`${w}px`;c.style.height=`${height}px`;}
  const ctx=c.getContext("2d");if(!ctx)return;ctx.setTransform(dpr,0,0,dpr,0,0);paintIndicatorDemo(ctx,w,height,{...frame,progress:p});};

 useEffect(()=>{paint(state.current.progress);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[frame,height]);
 useEffect(()=>{const el=host.current;if(!el||typeof ResizeObserver==="undefined")return;const ro=new ResizeObserver(()=>paint(state.current.progress));ro.observe(el);return()=>ro.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[frame]);
 useEffect(()=>{if(!playing)return;let raf=0,last=performance.now();state.current.clock=state.current.progress*PLAY_MS;
  const tick=(t:number)=>{const s=state.current;s.clock+=Math.min(64,t-last);last=t;if(s.clock>PLAY_MS+HOLD_MS)s.clock=0;const p=Math.min(1,s.clock/PLAY_MS);
   if(p!==s.progress){s.progress=p;paint(p);setProgress(p);}raf=requestAnimationFrame(tick);};
  raf=requestAnimationFrame(tick);return()=>cancelAnimationFrame(raf);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[playing,frame]);

 const caption=captions.length?captions[Math.min(captions.length-1,Math.floor(progress*captions.length*.999))]:"";
 const seek=(p:number)=>{setPlaying(false);state.current.progress=p;setProgress(p);paint(p);};
 return <div className="space-y-2">
  <div ref={host} className="relative overflow-hidden rounded border border-graphite-light bg-[#05080d]">
   <canvas ref={canvas} role="img" aria-label={caption} className="block"/>
   <span className="pointer-events-none absolute left-2 top-1.5 rounded bg-black/50 px-1.5 py-0.5 text-ui-xs text-neon-pewter">{ru?"Демо · синтетический рынок":"Demo · synthetic market"}</span>
  </div>
  <div className="flex items-center gap-2">
   <button type="button" onClick={()=>{if(progress>=1&&!playing){state.current.progress=0;setProgress(0);}setPlaying(v=>!v);}} aria-label={playing?(ru?"Пауза":"Pause"):(ru?"Играть":"Play")} className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/15 bg-white/[0.06] text-whiteout transition-colors hover:border-neon-glow/50 hover:text-neon-glow">
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">{playing?<path d="M2 1.5H4V8.5H2ZM6 1.5H8V8.5H6Z" fill="currentColor"/>:<path d="M2.5 1.2 8.6 5 2.5 8.8Z" fill="currentColor"/>}</svg>
   </button>
   <input type="range" min={0} max={1000} value={Math.round(progress*1000)} onChange={e=>seek(Number(e.target.value)/1000)} aria-label={ru?"Перемотка демо":"Scrub the demo"} className="h-1 min-w-0 flex-1 accent-[var(--color-neon-glow)]"/>
  </div>
  <p className="min-h-[2.4em] text-[11px] leading-snug text-gray-300" aria-live="polite">{caption}</p>
  {slider&&<label className="block font-mono text-ui-xs text-gray-500">
   <span className="flex justify-between"><span>{slider.label}</span><span className="text-whiteout">{slider.value}</span></span>
   <input type="range" min={slider.min} max={slider.max} step={slider.step} value={slider.value} onChange={e=>slider.onChange(Number(e.target.value))} className="mt-1 w-full accent-[var(--color-neon-glow)]"/>
  </label>}
 </div>;
}
