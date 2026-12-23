"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gridRange, rampColor, surfaceColors, type Grid3D } from "./Surface3D";
import { fitCanvas } from "@/lib/options/format";
import { originAt, sameSample, SurfaceAxes, SurfaceLegend, SurfaceInspection, type FocusProps } from "./SurfaceKey";
import { arrangeTicks, candidateTicks, compactStrike, mapColumn, mapColumns, SURFACE_MONO, type TextTick } from "./surfaceAxes";
import type { Sample } from "./surfaceInk";
import "./surface.css";

type MapProps = FocusProps & { grid: Grid3D; className?: string };

/** Every column and row here is taken directly from the same grid as the 3D
 * plot. A missing cell can be inspected on the map without making it a zero. */
export default function HeatMap2D({grid,className,active,onSelect,ru=false}: MapProps) {
  const hintId=useId();
  const wrap = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const crosshair = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({w:0,h:0});
  const [hover,setHover] = useState<Sample|null>(null);
  const [local,setLocal] = useState<Sample|null>(null);
  const chosen = active === undefined ? local : active;
  const focus = chosen ?? hover;
  const R = grid.z.length, C = grid.xLabels.length;
  const {min,max} = gridRange(grid);
  const {w,h} = size;
  const short = w<520;
  const l = short ? 68 : 110, t = 12;
  const W = w-l-32, H = h-t-34;
  const {centers,bounds}=useMemo(()=>mapColumns(grid),[grid]);
  const ready = C>0 && R>0 && W>0 && H>0;
  const rh = H / Math.max(R,1);
  const choose = (sample: Sample|null) => {
    if (onSelect) onSelect(sample);
    else setLocal(sample);
    setHover(null);
  };

  useLayoutEffect(()=>{
    const el=wrap.current;
    if (!el) return;
    const measure = ()=>setSize({w:el.clientWidth,h:el.clientHeight});
    measure();
    const obs=new ResizeObserver(measure);
    obs.observe(el);
    return ()=>obs.disconnect();
  },[]);

  useLayoutEffect(()=>{
    if (!base.current || w<=0 || h<=0) return;
    const ctx = fitCanvas(base.current,w,h);
    if (!ctx) return;
    ctx.clearRect(0,0,w,h);
    if (!ready) return;
    ctx.font=(short?"11px ":"12px ")+SURFACE_MONO;
    ctx.textBaseline="middle";
    ctx.fillStyle="#0b111d";
    ctx.fillRect(l,t,W,H);
    ctx.save();
    ctx.beginPath();ctx.rect(l,t,W,H);ctx.clip();
    ctx.strokeStyle="#223147";
    ctx.lineWidth=.8;
    ctx.beginPath();
    for (let i=0; i<W+H; i+=7) {
      ctx.moveTo(l+i,t);ctx.lineTo(l+i-H,t+H);
    }
    ctx.stroke();
    const dpr = ctx.canvas.width/w;
    const snap = (x:number)=>Math.round(x*dpr)/dpr;
    for (let r=0;r<R;r++) for (let c=0;c<C;c++) {
      const v=grid.z[r][c];
      if (v==null || !Number.isFinite(v)) continue;
      const x0=snap(l+W*bounds[c]),x1=snap(l+W*bounds[c+1]);
      const cw=x1-x0;
      const y0=snap(t+rh*(R-1-r)),y1=snap(t+rh*(R-r));
      const color = rampColor(grid.ramp,(v-min)/(max-min||1));
      ctx.fillStyle="rgb("+color.join(",")+")";
      ctx.fillRect(x0,y0,x1-x0,y1-y0);
      if (cw>5 && rh>5) {
        ctx.strokeStyle="#09163544";
        ctx.strokeRect(x0,y0,x1-x0,y1-y0);
      }
      const fillLight=color[0]*.21+color[1]*.72+color[2]*.07>151;
      const text=grid.zFormat(v);
      const measured=originAt(grid,{r,c})==="quoted";
      const centerX=l+W*centers[c], centerY=(y0+y1)/2;
      if (rh>24 && cw>43 && cw>=ctx.measureText(text).width+10) {
        ctx.fillStyle=fillLight?"#071021":"#eaf2ff";
        ctx.textAlign="center";
        ctx.fillText(text,centerX,centerY+(measured?5:0));
      }
      if(measured && cw>=1){
        // A quote is a contrasting diamond; below its nominal pixel size keep a
        // small edge mark instead of covering a neighboring interpolated cell.
        const radius=Math.min(3.2,cw*.37,rh*.32),cy=rh>24?y0+5:centerY;
        const cx=Math.max(x0+radius,Math.min(x1-radius,centerX));
        ctx.fillStyle=fillLight?"#091733":"#e6f4ff";
        ctx.beginPath();ctx.moveTo(cx,cy-radius);ctx.lineTo(cx+radius,cy);ctx.lineTo(cx,cy+radius);ctx.lineTo(cx-radius,cy);ctx.closePath();ctx.fill();
      }
    }
    if (grid.xMarker!=null && grid.xMarker>=0 && grid.xMarker<=C-1) {
      const c=Math.floor(grid.xMarker),x=l+W*(centers[c]+(centers[Math.min(c+1,C-1)]-centers[c])*(grid.xMarker-c));
      ctx.strokeStyle="#f7faff";
      ctx.lineWidth=1.2;ctx.setLineDash([5,4]);
      ctx.beginPath();ctx.moveTo(x,t);ctx.lineTo(x,t+H);ctx.stroke();ctx.setLineDash([]);
    }
    ctx.restore();
    const ticks:TextTick[]=[];
    for(const r of candidateTicks(grid.yLabels.map((_,r)=>r),short)){
      const text=short ? grid.yLabels[r].split(" · ")[0] : grid.yLabels[r];
      ticks.push({text,x:l-8,y:t+(R-r-.5)*rh,align:"right",maxWidth:l-12});
    }
    for(const c of candidateTicks(centers,short)){
      const text=short&&grid.units?.x==="USD"?compactStrike(grid.xLabels[c]):grid.xLabels[c];
      ticks.push({text,x:Math.min(w-ctx.measureText(text).width/2-5,l+W*centers[c]),y:t+H+16,align:"center"});
    }
    ctx.textAlign="left";ctx.fillStyle="#b9ccea";
    for(const tick of arrangeTicks(ticks,w,h,x=>ctx.measureText(x).width))ctx.fillText(tick.text,tick.textLeft,tick.y);
  },[grid,w,h,l,t,W,H,rh,min,max,short,R,C,ready,bounds,centers]);

  useLayoutEffect(()=>{
    if (!crosshair.current || w<=0 || h<=0) return;
    const ctx=fitCanvas(crosshair.current,w,h);
    if (!ctx) return;
    ctx.clearRect(0,0,w,h);
    if (!ready || !focus || focus.c>=C || focus.r>=R) return;
    const x=l+W*bounds[focus.c],cw=W*(bounds[focus.c+1]-bounds[focus.c]),y=t+(R-1-focus.r)*rh;
    const center=l+W*centers[focus.c];
    ctx.fillStyle="#07102652";
    ctx.fillRect(l,t,W,y-t);
    ctx.fillRect(l,y+rh,W,t+H-y-rh);
    ctx.strokeStyle="#c8dcff";
    ctx.lineWidth=.9;
    ctx.beginPath();ctx.moveTo(center,t);ctx.lineTo(center,t+H);ctx.stroke();
    ctx.strokeRect(l,y,W,rh);
    ctx.lineWidth=3.5;ctx.strokeStyle="#0c1832";
    ctx.strokeRect(x,y,cw,rh);
    ctx.lineWidth=1.65;ctx.strokeStyle="#fff";
    ctx.strokeRect(x,y,cw,rh);
  },[focus,w,h,l,t,W,H,rh,C,R,ready,bounds,centers]);

  const at = (e:React.MouseEvent<HTMLDivElement>)=>{
    const rect=e.currentTarget.getBoundingClientRect();
    const c=mapColumn(bounds,(e.clientX-rect.left-l)/W);
    const r=R-1-Math.floor((e.clientY-rect.top-t)/rh);
    return ready && c>=0 && r>=0 && c<C && r<R ? {r,c} : null;
  };
  const inspection=ready&&focus&&focus.r>=0&&focus.c>=0&&focus.r<R&&focus.c<C?focus:null;
  return <div className={"sf-stage "+(className??"")}>
    <SurfaceAxes grid={grid} mode="map" ru={ru}/>
    <div className="sf-plot" ref={wrap} data-mode="map" tabIndex={0}
      role="group" aria-describedby={hintId} aria-label={grid.zTitle+" · "+grid.xTitle+" × "+grid.yTitle}
      onPointerMove={e=>{if (!chosen) {const p=at(e);setHover(old=>sameSample(p,old)?old:p);}}}
      onPointerLeave={()=>setHover(null)}
      onClick={e=>{
        if ((e.target as HTMLElement).closest("button")) return;
        const p=at(e);
        choose(sameSample(p,chosen)?null:p);
      }}
      onKeyDown={e=>{
        if(e.target!==e.currentTarget)return;
        if (e.key==="Escape") {choose(null);return;}
        if (!ready || !e.key.startsWith("Arrow")) return;
        e.preventDefault();
        if (!focus) {choose({r:0,c:0});return;}
        const r = focus.r + (e.key==="ArrowUp"?1:e.key==="ArrowDown"?-1:0);
        const c = focus.c + (e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0);
        choose({r:Math.min(R-1,Math.max(0,r)),c:Math.min(C-1,Math.max(0,c))});
      }}>
      <canvas ref={base} aria-hidden/>
      <canvas ref={crosshair} aria-hidden/>
    </div>
    {ready&&<><SurfaceLegend grid={grid} min={min} max={max} colors={surfaceColors(grid.ramp)} ru={ru}/>
      <SurfaceInspection grid={grid} point={inspection} pinned={!!chosen} ru={ru} onClear={()=>{choose(null);wrap.current?.focus({preventScroll:true});}}/>
    </>}
    <span className="sr-only" id={hintId}>{ru?"Стрелками выбирайте ячейки, включая пропуски. Escape снимает выбор.":"Arrow keys inspect every cell, including gaps. Escape clears selection."}</span>
  </div>;
}
