"use client";

import { useId, useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { fitCanvas, niceTicks } from "@/lib/options/format";

import { shadeSurface, type Sample, type ScreenSample, type PaintLayer, type SampleOrigin } from "./surfaceInk";
import { originAt, sameSample, SurfaceAxes, SurfaceLegend, SurfaceInspection, type FocusProps } from "./SurfaceKey";
import { arrangeTicks, candidateTicks, compactStrike, SURFACE_MONO, xFraction, type TextTick } from "./surfaceAxes";
import "./surface.css";

export type Ramp = "iv" | "magma" | "ice" | "diverging";

export type Grid3D = {
  xLabels: string[];
  yLabels: string[];
  /** Stable IDs, independent of display rounding or a new DTE label. */
  xKeys?: string[];
  yKeys?: string[];
  /** True relative strike positions. Without them the axis is categorical. */
  xPos?: number[];
  /** Physical X values, used only where the data source confirms a numeric scale. */
  xValues?: number[];
  units?: { x?:string; y?:string; z?:string };
  expirySpacing?: string;
  /** Row positions in [0, 1]; uniform when omitted. */
  yPos?: number[];
  /** z[y][x]; null cells are left open. */
  z: (number | null)[][];
  xTitle: string;
  yTitle: string;
  zTitle: string;
  zFormat: (v: number) => string;
  ramp: Ramp;
  description?: (r:number,c:number)=>string;
  origin?: (r:number,c:number)=>SampleOrigin;
  /** False if adjacent finite samples are not connected in the source field. */
  joinX?: (r:number,left:number)=>boolean;
  /** Fractional x index of a reference line (spot, mid). */
  xMarker?: number | null;
  referenceLabel?: string;
};

type Stop = [number, [number, number, number]];
const RAMPS: Record<Ramp, Stop[]> = {
  iv: [
    [0, [15, 35, 87]],
    [0.20, [26, 66, 152]],
    [0.43, [45, 103, 207]],
    [0.64, [91, 103, 229]],
    [0.84, [151, 100, 224]],
    [1, [222, 155, 247]],
  ],
  magma: [
    [0, [18, 10, 58]],
    [0.25, [82, 24, 128]],
    [0.5, [158, 42, 150]],
    [0.72, [232, 86, 112]],
    [0.88, [250, 150, 90]],
    [1, [252, 226, 160]],
  ],
  ice: [
    [0, [6, 12, 34]],
    [0.3, [16, 52, 140]],
    [0.6, [38, 119, 254]],
    [0.82, [120, 196, 255]],
    [1, [236, 248, 255]],
  ],
  diverging: [
    [0, [240, 70, 90]],
    [0.35, [120, 34, 52]],
    [0.5, [26, 28, 36]],
    [0.65, [22, 60, 140]],
    [1, [110, 180, 255]],
  ],
};

export function rampColor(ramp: Ramp, x: number): [number, number, number] {
  const stops = RAMPS[ramp];
  const v = Math.max(0, Math.min(1, x));
  let j = 0;
  while (j < stops.length - 2 && v > stops[j + 1][0]) j++;
  const [x0, c0] = stops[j];
  const [x1, c1] = stops[j + 1];
  const k = (v - x0) / (x1 - x0);
  return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
}

export function gridRange(grid: Grid3D): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const row of grid.z)
    for (const v of row)
      if (v != null && Number.isFinite(v)) {
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
  if (!Number.isFinite(min)) return { min: 0, max: 1 };
  if (grid.ramp === "diverging") {
    const a = Math.max(Math.abs(min), Math.abs(max)) || 1;
    return { min: -a, max: a };
  }
  return { min, max };
}

// The camera is positioned above the XY plane for negative pitch in this
// projection. Keep a small angular margin at both ends to avoid an edge-on
// projection at the horizon and unstable perspective at the exact zenith.
const MIN_PITCH = -Math.PI / 2 + 0.015;
const MAX_PITCH = -0.015;
const DEFAULT_VIEW = { yaw: -0.32, pitch: -0.405, zoom: 1 };
export function clampSurfacePitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return DEFAULT_VIEW.pitch;
  return Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch));
}
export function surfaceCameraHeight(pitch: number): number {
  return -Math.sin(clampSurfacePitch(pitch));
}
export const SURFACE_VIEW_PRESETS = {
  // TOP looks down from the positive value axis, almost at the zenith.
  top: { yaw: 0, pitch: MIN_PITCH, zoom: 0.95 },
  iso: DEFAULT_VIEW,
  // Look straight across the expiry axis for a clean strike/value profile.
  side: { yaw: 0, pitch: -0.08, zoom: 1 },
} as const;
export type SurfaceView = { yaw: number; pitch: number; zoom: number };
export type ProjectedSurfacePoint = { sx: number; sy: number; d: number };

export function projectSurfacePoint(
  view: SurfaceView,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
): ProjectedSurfacePoint {
  const cy = Math.cos(view.yaw);
  const sy = Math.sin(view.yaw);
  const pitch = clampSurfacePitch(view.pitch);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const f = Math.min(width, height) * 1.08 * view.zoom;
  const cx0 = width * 0.5;
  const cy0 = height * 0.49;
  const yy = y - 0.55;
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  const y2 = yy * cp - z1 * sp;
  const z2 = yy * sp + z1 * cp;
  const persp = f / (4.2 + z2);
  return { sx: cx0 + x1 * persp, sy: cy0 - y2 * persp, d: z2 };
}
function frameSurface(
  ctx: CanvasRenderingContext2D, grid: Grid3D, view: SurfaceView, w: number, h: number,
  ink: { current: PaintLayer | null }, moving: boolean,
) {
  const { min, max } = gridRange(grid);
  const span = max - min || 1;
  const R = grid.z.length, C = grid.xLabels.length;
  const px = (c: number) => 2*xFraction(grid,c)-1;
  const pz = (r: number) => (grid.yPos?.[r] ?? r/(R-1))*2-1;
  const py = (v: number) => max === min ? .55 : (v-min)/span*1.1;
  // Fit the camera to the plotting box. Zoom and rotation never touch the data.
  const corners = [-1,1].flatMap(x=>[-1,1].flatMap(z=>[0,1.1].map(y=>[x,y,z] as const)));
  const unit = {...view,zoom:1};
  const bounds = corners.map(([x,y,z])=>projectSurfacePoint(unit,x,y,z,w,h));
  const left = Math.min(...bounds.map(p=>p.sx)), right = Math.max(...bounds.map(p=>p.sx));
  const top = Math.min(...bounds.map(p=>p.sy)), bottom = Math.max(...bounds.map(p=>p.sy));
  const narrow=w<500;
  const zTick=(v:number)=>grid.zFormat(v).replace(/\.0+(?=%$)/,"");
  const levels=niceTicks(min,max,narrow?4:5);
  ctx.font=(narrow?"11px ":"12px ")+SURFACE_MONO;
  const labelW=Math.max(0,...levels.map(v=>ctx.measureText(zTick(v)).width));
  const padL=Math.min(w*.24,Math.max(48,labelW+17)),padR=narrow?70:118;
  const inset=61+20*Math.max(0,1-Math.abs(Math.cos(view.pitch))/.28);
  const fit=Math.min(Math.max(w*.52,w-padL-padR)/(right-left),Math.max(h*.56,h-inset)/(bottom-top))*view.zoom;
  const project = (x: number,y: number,z: number) => {
    const p = projectSurfacePoint(unit,x,y,z,w,h);
    return {sx:(w+padL-padR)/2+(p.sx-(left+right)/2)*fit, sy:h*.46+(p.sy-(top+bottom)/2)*fit, d:p.d};
  };
  const line = (a: ProjectedSurfacePoint,b: ProjectedSurfacePoint,stroke="#25334b") => {
    ctx.strokeStyle = stroke;
    ctx.beginPath();ctx.moveTo(a.sx,a.sy);ctx.lineTo(b.sx,b.sy);ctx.stroke();
  };
  ctx.lineWidth = .8;
  for (let i=0;i<=8;i++) {
    const v = -1+i/4;
    line(project(v,0,-1),project(v,0,1),"#1b273e");
    line(project(-1,0,v),project(1,0,v),"#1b273e");
  }
  const near = Math.cos(view.yaw) >= 0 ? -1 : 1;
  const flank = Math.cos(view.yaw) >= 0 ? 1 : -1;
  line(project(-1,0,near),project(1,0,near),"#506887");
  line(project(flank,0,-1),project(flank,0,1),"#506887");
  if (grid.xMarker != null && grid.xMarker >= 0 && grid.xMarker <= C-1) {
    ctx.setLineDash([4,4]);
    line(project(px(grid.xMarker),0,-1),project(px(grid.xMarker),0,1),"#c6d7f1");
    ctx.setLineDash([]);
  }

  // Axis labels share one collision budget. Titles/units live outside the canvas
  // so rotation never hides what the axes mean. Ticks are abbreviated only here.
  const ticks:TextTick[]=[];
  ctx.textBaseline="middle";
  const zCorner = corners.filter(([,y])=>!y).sort(([x1,,z1],[x2,,z2])=>project(x1,0,z1).sx-project(x2,0,z2).sx)[0];
  const [ax,,az] = zCorner;
  if (Math.abs(Math.cos(view.pitch))>.18) {
    line(project(ax,0,az),project(ax,1.1,az),"#576e96");
    for (const value of levels) {
      const p=project(ax,py(value),az);
      line(p,{...p,sx:p.sx-4},"#94a9c5");
      ticks.push({x:p.sx-8,y:p.sy,text:zTick(value),align:"right",color:"#c8d9ef"});
    }
  }
  const overhead = Math.abs(Math.cos(view.pitch)) < .18;
  const baseline = overhead ? Math.min(h-34,Math.max(...corners.map(([x,y,z])=>project(x,y,z).sy))) : 0;
  for (const c of candidateTicks(grid.xLabels.map((_,c)=>xFraction(grid,c)),narrow)) {
    const p=project(px(c),0,near);
    if(overhead)p.sy=baseline;
    const dy=p.sy>=project(px(c),0,-near).sy ? 15 : -15;
    ticks.push({x:p.sx,y:p.sy+dy,text:grid.units?.x==="USD"&&narrow?compactStrike(grid.xLabels[c]):grid.xLabels[c],align:"center"});
  }
  // The straight-across side preset deliberately collapses expiry to a profile.
  if(Math.abs(Math.cos(view.pitch))<.25||Math.abs(view.pitch)>.16||Math.abs(Math.sin(view.yaw))>.16){
    for(const r of candidateTicks(grid.z.map((_,r)=>pz(r)),narrow)){
      const p=project(flank,0,pz(r));
      const tick=grid.units?.y==="UTC" ? grid.yLabels[r].split(" · ")[0] : grid.yLabels[r];
      ticks.push({x:p.sx+8,y:p.sy,text:tick,align:"left"});
    }
  }
  ctx.textAlign="left";
  for(const t of arrangeTicks(ticks,w,h,x=>ctx.measureText(x).width)){
    ctx.fillStyle=t.color??"#aec4e4";
    ctx.fillText(t.text,t.textLeft,t.y);
  }
  const mesh = grid.z.map((row,r)=>row.map((v,c): ScreenSample|null=>{
    if (v==null || !Number.isFinite(v)) return null;
    const color = rampColor(grid.ramp,(v-min)/span);
    return {...project(px(c),py(v),pz(r)),r,c,color,origin:originAt(grid,{r,c}) as SampleOrigin};
  }));
  const {markers,trace} = shadeSurface(ctx,mesh,w,h,ink,moving,grid.joinX);
  const visibility = new Map<number,ScreenSample>(markers.map(p=>[p.r*C+p.c,p] as const));
  return { grid, mesh, markers, trace, visibility };
}

type Scene = ReturnType<typeof frameSurface>;

function accentPoint(ctx: CanvasRenderingContext2D, scene: Scene, p: ScreenSample) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.shadowBlur = 8;
  ctx.shadowColor = "#5298ff";
  scene.trace(ctx,scene.mesh[p.r],"#edf8ff",1.65);
  ctx.shadowBlur = 0;
  ctx.setLineDash([3,3]);
  scene.trace(ctx,scene.mesh.map(row=>row[p.c]),"#c0dbff",1.25);
  ctx.setLineDash([]);
  const halo = ctx.createRadialGradient(p.sx,p.sy,1,p.sx,p.sy,21);
  halo.addColorStop(0,"#bcdfff");
  halo.addColorStop(.24,"#5fa3ff99");
  halo.addColorStop(1,"#3982ff00");
  ctx.fillStyle = halo;
  ctx.fillRect(p.sx-21,p.sy-21,42,42);
  ctx.beginPath();ctx.arc(p.sx,p.sy,8.5,0,Math.PI*2);
  ctx.strokeStyle="#e0f1ff";ctx.lineWidth=1;ctx.stroke();
  ctx.beginPath();
  const r=4;
  if(p.origin==="quoted"){
    ctx.moveTo(p.sx,p.sy-r);ctx.lineTo(p.sx+r,p.sy);ctx.lineTo(p.sx,p.sy+r);ctx.lineTo(p.sx-r,p.sy);ctx.closePath();
  } else ctx.arc(p.sx,p.sy,r,0,Math.PI*2);
  ctx.strokeStyle=p.origin==="interpolated"?"#e0f1ff":"#326cc8";ctx.lineWidth=1.45;ctx.stroke();
  if(p.origin!=="interpolated"){ctx.fillStyle="#fff";ctx.fill();}
  ctx.restore();
}

export function surfaceColors(ramp: Ramp) {
  return RAMPS[ramp].map(([at,rgb])=>"rgb("+rgb.join(",")+") "+at*100+"%");
}

type PlotProps = FocusProps & { grid: Grid3D; className?: string; empty?: string; initialView?:SurfaceView; rememberView?:(view:SurfaceView)=>void };
const zoom = (v:number) => Math.max(.55,Math.min(2.6,v));

export default function Surface3D({grid,className,empty,active,onSelect,ru=false,initialView,rememberView}: PlotProps) {
  const hintId=useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const ink = useRef<PaintLayer|null>(null);
  const [size, setSize] = useState({w:0,h:0});
  const [view,setView] = useState<SurfaceView>(()=>initialView??DEFAULT_VIEW);
  useEffect(()=>{rememberView?.(view);},[rememberView,view]);
  const [hover,setHover] = useState<Sample|null>(null);
  const [local,setLocal] = useState<Sample|null>(null);
  const [dragging,setDragging] = useState(false);
  const [scene,setScene] = useState<Scene|null>(null);
  const drag = useRef<{x:number;y:number;yaw:number;pitch:number;moved:boolean;id:number}|null>(null);
  const chosen = active === undefined ? local : active;
  const focus = chosen ?? hover;
  const R = grid.z.length, C = grid.xLabels.length;
  const hasNumeric=useMemo(()=>grid.z.some(row=>row.some(v=>v!=null&&Number.isFinite(v))),[grid]);
  const ok = R>=2 && C>=2 && hasNumeric;
  const selected = focus && scene?.grid===grid && focus.r<R && focus.c<C ? scene.visibility.get(focus.r*C+focus.c) : null;
  const inBounds = focus!=null && focus.r>=0 && focus.c>=0 && focus.r<R && focus.c<C;
  const inspection=inBounds?focus:null;
  const missing = inspection!=null && originAt(grid,inspection)==="missing";
  const projected = focus && scene?.grid===grid ? scene.mesh[focus.r]?.[focus.c] : null;
  const choose = (point: Sample | null) => {
    setHover(null);
    if (onSelect) onSelect(point);
    else setLocal(point);
  };
  const {min,max} = gridRange(grid);
  const magnify = (delta:number) => {
    setHover(null);
    setView(v=>({...v,zoom:zoom(v.zoom*delta)}));
  };
  const reset = () => { setView(DEFAULT_VIEW); setHover(null); };
  const clear=()=>{choose(null);wrapRef.current?.focus({preventScroll:true});};

  useEffect(()=>{
    const target = wrapRef.current;
    if (!target) return;
    const measure = () => setSize({w:target.clientWidth,h:target.clientHeight});
    const obs = new ResizeObserver(measure);
    obs.observe(target);
    measure();
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || !e.deltaY) return;
      e.preventDefault();
      magnify(e.deltaY < 0 ? 1.09 : 1/1.09);
    };
    target.addEventListener("wheel",wheel,{passive:false});
    return () => { obs.disconnect(); target.removeEventListener("wheel",wheel); };
  },[]);

  useLayoutEffect(()=>{
    const {w,h} = size;
    if (!base.current || w<20 || h<20) return;
    const ctx = fitCanvas(base.current,w,h);
    if (!ctx) return;
    ctx.clearRect(0,0,w,h);
    setScene(ok ? frameSurface(ctx,grid,view,w,h,ink,dragging) : null);
  },[size,grid,view,ok,dragging]);
  useLayoutEffect(()=>{
    if (!overlay.current || size.w<20 || size.h<20) return;
    const ctx = fitCanvas(overlay.current,size.w,size.h);
    if (!ctx) return;
    ctx.clearRect(0,0,size.w,size.h);
    if (scene && selected) accentPoint(ctx,scene,selected);
  },[scene,selected,size]);

  const hit = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scene || scene.grid !== grid) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX-rect.left, y = e.clientY-rect.top;
    let closest: ScreenSample | null = null;
    let best = e.pointerType === "touch" ? 15*15 : 9*9;
    for (const p of scene.markers) {
      const d = (p.sx-x)**2 + (p.sy-y)**2;
      if (d<best || (closest && Math.abs(best-d)<.25 && p.d<closest.d)) {
        closest=p;
        best=d;
      }
    }
    return closest && {r:closest.r,c:closest.c};
  };

  const controls = [
    {id:"top",label:"TOP",name:ru?"Сверху":"Top view"},
    {id:"iso",label:"ISO",name:ru?"Под углом":"Isometric view"},
    {id:"side",label:"SIDE",name:ru?"Сбоку":"Side view"},
  ] as const;
  return <div className={"sf-stage select-none "+(className??"")}>
    {ok && <div className="sf-controls">
      {controls.map(({id,name,label})=>{
        const camera = SURFACE_VIEW_PRESETS[id];
        return <button key={id} type="button" title={name} aria-label={name}
          aria-pressed={Math.abs(view.pitch-camera.pitch)<.04 && Math.abs(view.yaw-camera.yaw)<.04}
          onClick={()=>{setHover(null);setView({...camera,zoom:view.zoom});}}>{label}</button>;
      })}
      <i/>
      <button type="button" onClick={reset} aria-label={ru?"Сбросить вид":"Reset view"}>{ru?"Сброс":"RESET"}</button>
      <span className="sf-zoom">{Math.round(100*view.zoom)}%</span>
      <button type="button" aria-label={ru?"Уменьшить":"Zoom out"} onClick={()=>magnify(1/1.16)}>−</button>
      <button type="button" aria-label={ru?"Увеличить":"Zoom in"} onClick={()=>magnify(1.16)}>+</button>
    </div>}
    {ok&&<SurfaceAxes grid={grid} mode="3d" ru={ru}/>}
    <div className="sf-plot" ref={wrapRef} data-mode="3d" data-drag={dragging} tabIndex={0}
      role="group" aria-describedby={hintId} aria-label={grid.zTitle+" · "+grid.xTitle+" × "+grid.yTitle}
      onKeyDown={e=>{
        if(e.target!==e.currentTarget)return;
        if (e.key==="Escape") {choose(null);return;}
        if (e.key==="Home") {e.preventDefault();reset();return;}
        if (e.key==="+" || e.key==="-") {e.preventDefault();magnify(e.key==="+" ? 1.09 : 1/1.09);return;}
        const dr=e.key==="ArrowUp"?1:e.key==="ArrowDown"?-1:0;
        const dc=e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0;
        if(!ok||(!dr&&!dc))return;
        e.preventDefault();
        if(!inspection){const initial=scene?.markers.at(-1);choose(initial?{r:initial.r,c:initial.c}:{r:0,c:0});return;}
        choose({r:Math.max(0,Math.min(R-1,inspection.r+dr)),c:Math.max(0,Math.min(C-1,inspection.c+dc))});
      }}
      onPointerDown={e=>{
        if (e.button!==0 || drag.current || (e.target as HTMLElement).closest("button")) return;
        drag.current={x:e.clientX,y:e.clientY,yaw:view.yaw,pitch:view.pitch,moved:false,id:e.pointerId};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const held = drag.current;
        if (!held) {
          if (!chosen) {
            const next = hit(e);
            setHover(old=>sameSample(old,next)?old:next);
          }
          return;
        }
        if (held.id!==e.pointerId) return;
        const dx = e.clientX-held.x, dy = e.clientY-held.y;
        if (!held.moved && Math.abs(dx)+Math.abs(dy)<4) return;
        held.moved = true;
        setDragging(true);
        setHover(null);
        setView(v=>({...v,yaw:held.yaw+dx*.008,pitch:clampSurfacePitch(held.pitch+dy*.006)}));
      }}
      onPointerUp={e=>{
        if (drag.current?.id!==e.pointerId) return;
        if (!drag.current.moved) {
          const point = hit(e);
          choose(sameSample(chosen,point)?null:point);
        }
        drag.current=null;
        setDragging(false);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onLostPointerCapture={()=>{drag.current=null;setDragging(false);}}
      onPointerCancel={()=>{drag.current=null;setDragging(false);}}
      onPointerLeave={()=>{if (!drag.current) setHover(null);}}
      onDoubleClick={e=>{if (!(e.target as HTMLElement).closest("button")) reset();}}>
      <canvas ref={base} aria-hidden/>
      <canvas ref={overlay} aria-hidden/>
      {!ok && <p className="absolute inset-0 grid place-items-center p-4 text-xs text-neon-ash">
        {empty??(!hasNumeric?(ru?"Нет высоты для этих координат.":"No values at these coordinates."):
          ru?"Для 3D нужны две координаты на каждой оси.":"3D needs at least two positions on each axis.")}
      </p>}
    </div>
    {ok&&<><SurfaceLegend grid={grid} min={min} max={max} colors={surfaceColors(grid.ramp)} ru={ru}/>
      <SurfaceInspection grid={grid} point={inspection} pinned={!!chosen} ru={ru} onClear={clear}
        notice={chosen&&missing?(ru?"У ячейки нет высоты; координаты сохранены.":"This cell has no height. Its coordinates stay selected."):
          chosen&&projected&&!selected&&!dragging?(ru?"Точка скрыта в этом ракурсе. Поверните поверхность или откройте карту.":"Point is hidden in this view. Rotate the surface or switch to Map."):undefined}/>
    </>}
    <span className="sr-only" id={hintId}>{ru?"Стрелки выбирают узел. Плюс и минус меняют масштаб. Home сбрасывает вид, Escape снимает выбор.":"Arrow keys inspect grid coordinates. Plus and minus zoom. Home resets the view; Escape clears selection."}</span>
  </div>;
}
