"use client";
import {useCallback,useEffect,useMemo,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {cleanPoints,lowerBound,niceTicks,numericDomain,panRange,sampleStep,validCandle,zoomRange,type NativeCandle,type NativePoint,type NativeRange} from "@/lib/chart/nativeMath";
import {candlePaintWindow} from "@/lib/chart/candlePaint";
import {setChartInteracting} from "@/lib/chartTimeRange";
import {useChartSync} from "@/lib/chart/ChartSyncContext";
import {qty,type DrawingData} from "@/lib/chart/nativeDrawing";
import {isCursorTool,isDrawingTool} from "@/lib/chart/drawingTools";
import {profileFromCandles,pixelRows,rowPixels,type RangeProfile} from "@/lib/chart/volumeProfile";
import {visibleSessions,paintSessions,chartClock,profilePixels} from "@/lib/chart/sessionHours";
import {LiveCandles,type LiveTrade} from "@/lib/chart/liveCandles";
import {useChartDrawings,type DrawTransform} from "@/hooks/useChartDrawings";

import type {LiveReady,WireTrade} from "@/lib/orderflow/wire";
import ChartDrawingToolbar,{DrawingFavoritesBar,DrawingInspector,TOOLBAR_W} from "./ChartDrawingToolbar";
import ChartNavigation from "./ChartNavigation";
import ChartObservationLegend from "./ChartObservationLegend";
import {chartTarget,chartObservation,type ChartTarget,type CursorCadence} from "@/lib/chart/cursorObservation";

import type {LiquidationMap,MapMode} from "@/lib/liquidations/map";
import {drawLiquidationMap} from "@/lib/liquidations/render";
export type NativeTrace={id:string;name:string;color:string;points:NativePoint[];type?:"line"|"histogram"|"area";width?:number;dash?:number[];autoscale?:boolean};
export type NativePriceLine={value:number;color:string;label?:string;/** Draw only between these times instead of across the whole chart. */from?:number;to?:number;solid?:boolean};
export type NativeBand={id:string;color:string;points:{at:number;lower:number;upper:number}[]};
/** Volume by price on the right edge: off, the visible range, or the whole stored history (`allTimeCandles`). */
export type ProfileMode="off"|"visible"|"all";
/** Trades of one venue that keep the newest candle live between history refreshes. */
/** Optional local replay events supplied by the embedding application. No transport is opened here. */
export type LiveSource={symbol:string;exchange:string;interval:number;events:EventTarget};
type Props={flow?:import("@/lib/orderflow/chartFlow").ChartFlow;sessionHours?:boolean;sessionRu?:boolean;timeZone?:string;profileWidth?:number;traces?:NativeTrace[];candles?:NativeCandle[];bands?:NativeBand[];priceLines?:NativePriceLine[];strips?:{at:number;color:string}[];valueBounds?:[number,number];fitToken?:number;height?:number;fill?:boolean;threshold?:number|null;markers?:number[];focusAt?:number|null;title?:string;hideTimeAxis?:boolean;controls?:boolean;enableDrawing?:boolean;sync?:"publish"|"follow";onVisibleRange?:(from:number,to:number)=>void;onHover?:(at:number|null)=>void;onPointClick?:(at:number)=>void;onRangeSelect?:(from:number,to:number)=>void;selection?:NativeRange|null;selectMode?:boolean;map?:LiquidationMap|null;mapMode?:MapMode;mapOpacity?:number;theme?:{background?:string;grid?:string;up?:string;down?:string};mini?:boolean;
 /** Saved drawings key (one per symbol); drawings stay in memory only without it. */drawingKey?:string|null;live?:LiveSource|null;profile?:ProfileMode;allTimeCandles?:NativeCandle[];
 /** Explicit candle interval in ms or a calendar-month tag; null for unknown intervals (never infer one from outages). */cursorInterval?:CursorCadence;
 /** Draw the last value as a tag on the right scale (on by default; off where one trace has no single "last value"). */lastLabel?:boolean;
 /** Called when the view reaches the oldest loaded bar, so the owner can load an older page. */onNeedHistory?:()=>void};
const EMPTY_TRACES:NativeTrace[]=[],EMPTY_CANDLES:NativeCandle[]=[],EMPTY_BANDS:NativeBand[]=[],EMPTY_LINES:NativePriceLine[]=[],EMPTY_STRIPS:{at:number;color:string}[]=[],EMPTY_MARKERS:number[]=[],EMPTY_THEME={};
const fmt=(v:number)=>v.toLocaleString("en-US",{maximumSignificantDigits:7});
const day=(at:number)=>new Date(at).toISOString().slice(0,10);
type Index={candles:NativeCandle[];candleTimes:number[];times:number[];step:number;candleStep:number;first:number;last:number};
type View={from:number;to:number};

export default function NativeChart({flow,sessionHours=false,sessionRu=false,timeZone="UTC",profileWidth=18,traces=EMPTY_TRACES,candles=EMPTY_CANDLES,bands=EMPTY_BANDS,priceLines=EMPTY_LINES,strips=EMPTY_STRIPS,valueBounds,fitToken=0,height=240,fill=false,threshold,markers=EMPTY_MARKERS,focusAt,title,hideTimeAxis=false,controls=true,enableDrawing=false,sync,onVisibleRange,onHover,onPointClick,onRangeSelect,selection,selectMode=false,map=null,mapMode="estimated",mapOpacity=.45,theme=EMPTY_THEME,mini=false,drawingKey=null,live=null,profile="off",allTimeCandles,onNeedHistory,cursorInterval=null,lastLabel=true}:Props){
 const clock=useMemo(()=>chartClock(timeZone),[timeZone]);
 const sessionCache=useRef<{key:string;segments:ReturnType<typeof visibleSessions>}|null>(null);
 const host=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),frame=useRef(0),lastFrame=useRef(0);
 const sharedAt=useRef<number|null>(null);
 // Pointer time from whichever synced chart is hovered: a guide line in every pane, a date on the visible time axis.
 const linkedAt=useRef<number|null>(null);
 // Same data preparation as before, done once per data change instead of on every paint.
 const normalized=useMemo(()=>traces.map(t=>{const points=cleanPoints(t.points),ts=points.map(p=>p.at);return {...t,points,ts,step:sampleStep(ts)};}),[traces]);
 const ordered=useMemo(()=>[...new Map(candles.filter(p=>Number.isFinite(p.at)).map(p=>[p.at,p])).values()].sort((a,b)=>a.at-b.at),[candles]);
 const liveRef=useRef<LiveCandles|null>(null);
 const indexRef=useRef<{key:unknown[];version:number;value:Index}|null>(null);
 const windowRef=useRef<{src:NativeCandle[];from:number;to:number;width:number;result:ReturnType<typeof candlePaintWindow>}|null>(null);
 const densityLabel=useRef<HTMLSpanElement>(null);
 const dataIndex=useCallback(():Index=>{
  const merger=liveRef.current,version=merger?.version??0,key=[ordered,normalized,merger,merger?.calendarVersion];
  const cached=indexRef.current;
  if(cached&&cached.key.every((k,i)=>k===key[i])){
   // New prices in the same live bucket do not change a single historical timestamp.
   if(cached.version!==version&&merger){cached.value={...cached.value,candles:merger.candles()};cached.version=version;}
   return cached.value;
  }
  const merged=merger?merger.candles():ordered,candleTimes=merged.map(c=>c.at);
  const extra=normalized.flatMap(t=>t.ts),times=extra.length?[...new Set([...candleTimes,...extra])].sort((a,b)=>a-b):candleTimes;
  const candleStep=sampleStep(candleTimes),value={candles:merged,candleTimes,times,step:extra.length?sampleStep(times):candleStep,candleStep,first:times[0]??0,last:times.at(-1)??0};
  indexRef.current={key,version,value};return value;
 },[ordered,normalized]);
 const observationCount=useMemo(()=>new Set([...ordered.filter(validCandle).map(p=>p.at),...normalized.flatMap(t=>t.points.filter(p=>p.value!=null&&Number.isFinite(p.value)).map(p=>p.at))]).size,[ordered,normalized]);
 // View, scale and pointer live in refs: panning, zooming and hovering repaint the canvas without a React render.
 const viewRef=useRef<View|null>(null),followRef=useRef(true),yZoom=useRef(1),yPan=useRef(0),autoRef=useRef(true),logRef=useRef(false);
 const sizeRef=useRef({w:600,h:height});
 const [following,setFollowing]=useState(true),[log,setLog]=useState(false),[autoScale,setAutoScale]=useState(true),[hover,setHover]=useState<ChartTarget|null>(null),[,setTick]=useState(0);
 const lastCursor=useRef<{target:ChartTarget|null;observationAt:number|null}>({target:null,observationAt:null});
 const spaceHand=useRef(false),historySeeded=useRef(false),fixedDomain=useRef<{log:boolean;lo:number;hi:number}|null>(null);
 const drag=useRef<{x:number;y:number;range:View;axis:boolean;pan:number;start:number;measure?:boolean}|null>(null),measureDraft=useRef<{from:number;to:number}|null>(null),pointer=useRef<{x:number;y:number}|null>(null),transform=useRef<(DrawTransform&{top:number})|null>(null);
 const anim=useRef({shown:null as number|null,tickAt:0,lastClose:null as number|null});
 const profileCache=useRef<{key:string;value:RangeProfile}|null>(null),allTimeCache=useRef<{src:NativeCandle[];value:RangeProfile}|null>(null);
 const latest=useRef({normalized,bands,priceLines,strips,valueBounds,threshold,markers,map,mapMode,mapOpacity,theme,hideTimeAxis,mini,selection,profile,allTimeCandles,profileWidth,clock,sessionHours,sessionRu});
 latest.current={normalized,bands,priceLines,strips,valueBounds,threshold,markers,map,mapMode,mapOpacity,theme,hideTimeAxis,mini,selection,profile,allTimeCandles,profileWidth,clock,sessionHours,sessionRu};
 const schedule=useCallback(()=>{if(!frame.current)frame.current=requestAnimationFrame(t=>paintRef.current(t));},[]);
 useEffect(()=>{schedule();return flow?.subscribe(schedule);},[flow,schedule]);
 useEffect(()=>{profileCache.current=null;},[ordered]);
 const draw=useChartDrawings({storageKey:enableDrawing?drawingKey:null,candles:()=>dataIndex().candles,invalidate:schedule,onZoom:(from,to)=>updateView({from,to})});
 const toolbarW=enableDrawing&&!draw.prefs.collapsed?TOOLBAR_W:0;
 // Panes that follow the main chart keep its toolbar strip empty, so a timestamp has one x in every pane.
 const ch=useChartSync();
 const [sharedInset,setSharedInset]=useState(()=>sync==="follow"?ch.getChartLeftInset():0);
 useEffect(()=>{if(sync==="publish"){ch.setChartLeftInset(toolbarW);return()=>ch.setChartLeftInset(0);}if(sync==="follow"){setSharedInset(ch.getChartLeftInset());return ch.subscribeChartLeftInset(setSharedInset);}},[ch,sync,toolbarW]);
 const inset=sync==="follow"?sharedInset:toolbarW;
 useEffect(()=>{if(!sync||mini)return;return ch.subscribeChartHoverTime(at=>{linkedAt.current=at;schedule();});},[ch,sync,mini,schedule]);
 const needHistory=useRef(onNeedHistory);needHistory.current=onNeedHistory;
 /** Ask for older bars once the left edge of the view is within a tenth of the span from the oldest bar. */
 const checkHistory=useCallback((range:View)=>{const cb=needHistory.current;if(!cb)return;const ix=dataIndex();if(ix.times.length<2)return;if(range.from<=ix.first+(range.to-range.from)*.1)cb();},[dataIndex]);
 const defaultView=(ix:Index):View=>({from:ix.times[Math.max(0,ix.times.length-200)]??0,to:ix.last+ix.step*3});
 const active=()=>viewRef.current??defaultView(dataIndex());
 const setFollow=(v:boolean)=>{followRef.current=v;setFollowing(f=>f===v?f:v);};
 const applyingLinked=useRef(false);
 const updateView=useCallback((range:View,follow=false)=>{viewRef.current=range;setFollow(follow);if(sync==="publish"){const {times}=dataIndex();ch.setVisibleTimeRange({from:range.from/1000,to:range.to/1000});if(!follow&&!applyingLinked.current)ch.announceRange({from:range.from/1000,to:range.to/1000});const lo=lowerBound(times,range.from),hi=lowerBound(times,range.to);ch.setVisibleLogicalRange({from:lo,to:hi});onVisibleRange?.(lo,hi);}if(!follow)checkHistory(range);schedule();},[ch,sync,onVisibleRange,dataIndex,schedule,checkHistory]);
 /** Keep the newest bar in view while following; a user's own range is left alone. */
 const followTail=useCallback(()=>{const ix=dataIndex();if(!ix.last||drag.current)return;const view=viewRef.current;if(!view||followRef.current){const firstHistory=!historySeeded.current&&ix.times.length>=2;if(firstHistory)historySeeded.current=true;const span=view&&!firstHistory?view.to-view.from:(ix.last-(ix.times[Math.max(0,ix.times.length-200)]??ix.first)+ix.step*3);const to=ix.last+ix.step*3;if(!view||firstHistory||Math.abs(view.to-to)>1)updateView({from:to-span,to},true);}},[dataIndex,updateView]);
 useEffect(()=>{liveRef.current?.setServer(ordered);followTail();if(viewRef.current&&!followRef.current)checkHistory(viewRef.current);schedule();},[ordered,normalized,followTail,schedule,checkHistory]);
 useEffect(()=>{if(fitToken>0){const ix=dataIndex();if(ix.times.length){updateView({from:ix.first-ix.step*.5,to:ix.last+ix.step*2});yZoom.current=1;yPan.current=0;}}},[fitToken]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(focusAt)updateView({from:focusAt-3600000,to:focusAt+3600000});},[focusAt]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(sync!=="follow")return;return ch.subscribeVisibleTimeRange(range=>{if(typeof range?.from==="number"&&typeof range.to==="number"){viewRef.current={from:range.from*1000,to:range.to*1000};setFollow(false);schedule();}});},[ch,sync,schedule]);
 // A linked Dashboard panel moved its time window: show the same window here (the main chart only).
 useEffect(()=>{if(sync!=="publish"||mini)return;return ch.subscribeLinkedRange(range=>{if(typeof range?.from==="number"&&typeof range.to==="number"&&range.to>range.from){applyingLinked.current=true;try{updateView({from:range.from*1000,to:range.to*1000});}finally{applyingLinked.current=false;}}});},[ch,sync,mini,updateView]);
 useEffect(()=>{if(!host.current)return;const observer=new ResizeObserver(([e])=>{sizeRef.current={w:Math.max(1,e.contentRect.width-inset),h:fill?Math.max(60,e.contentRect.height):height};schedule();});observer.observe(host.current);return()=>observer.disconnect();},[height,fill,inset,schedule]);
 // Live trades: the newest candle moves with every print, like the footprint's live bar.
 useEffect(()=>{
  if(!live||mini||!(live.interval>0)||live.interval>604_800_000){liveRef.current=null;schedule();return;}
  const merger=new LiveCandles(live.interval);merger.setServer(ordered);liveRef.current=merger;let venues:string[]=[];let legendAt=0;
  const feed=live.events;const controller=new AbortController();
  feed.addEventListener("ready",e=>{try{venues=(JSON.parse((e as MessageEvent).data) as LiveReady).venues.map(v=>v.exchange);}catch{/* malformed frame */}},{signal:controller.signal});
  feed.addEventListener("trades",e=>{try{const list=JSON.parse((e as MessageEvent).data) as WireTrade[];const mine:LiveTrade[]=[];for(const t of list)if(venues[t[4]]===live.exchange)mine.push([t[0],t[1],t[2]]);if(mine.length&&merger.add(mine)){anim.current.tickAt=performance.now();followTail();schedule();const now=Date.now();if(now-legendAt>500){legendAt=now;setTick(v=>v+1);}}}catch{/* malformed frame */}},{signal:controller.signal});
  return()=>{controller.abort();if(liveRef.current===merger)liveRef.current=null;};
 },[live?.events,live?.symbol,live?.exchange,live?.interval,mini]);// eslint-disable-line react-hooks/exhaustive-deps

 const profileFor=useCallback((from:number,to:number,rows:number)=>profileFromCandles(dataIndex().candles,from,to,{rows}),[dataIndex]);
 const paint=(now:number)=>{
  frame.current=0;const dt=lastFrame.current?Math.min(100,now-lastFrame.current):16;lastFrame.current=now;
  const c=canvas.current,props=latest.current;if(!c)return;const ctx=c.getContext("2d");if(!ctx)return;
  const {normalized,bands,priceLines,strips,valueBounds,threshold,markers,map,mapMode,mapOpacity,theme,hideTimeAxis,mini,selection,profile,allTimeCandles,profileWidth,clock,sessionHours,sessionRu}=props;
  const ix=dataIndex(),ordered=ix.candles,view=active(),size=sizeRef.current;let animating=false;
  // The viewport is imperative; JSX re-renders only on state changes. Expose
  // the coordinates of the frame actually painted, including the final drag.
  const wrapper=host.current?.parentElement;
  if(wrapper){
   const a=String(view.from),b=String(view.to);
   if(wrapper.dataset.viewFrom!==a)wrapper.dataset.viewFrom=a;
   if(wrapper.dataset.viewTo!==b)wrapper.dataset.viewTo=b;
  }
  const dpr=Math.min(2,window.devicePixelRatio||1),w=size.w,h=size.h;if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle=theme.background??"#070b12";ctx.fillRect(0,0,w,h);
  const gutter=mini?0:80,bottom=mini?0:28,top=mini?1:12,pw=Math.max(1,w-gutter),ph=Math.max(1,h-bottom-top),span=Math.max(1,view.to-view.from),x=(at:number)=>(at-view.from)/span*pw;
  let win=windowRef.current;
  if(!win||win.src!==ordered||win.from!==view.from||win.to!==view.to||win.width!==pw){
   win=windowRef.current={src:ordered,from:view.from,to:view.to,width:pw,result:candlePaintWindow(ordered,ix.candleTimes,view.from,view.to,pw,ix.candleStep)};
  }
  const {bars:visibleCandles,tail,maxVolume,compressed}=win.result;
  if(wrapper){const mode=compressed?"pixel":"candle";if(wrapper.dataset.density!==mode)wrapper.dataset.density=mode;}
  if(densityLabel.current)densityLabel.current.hidden=!compressed;
  const visibleTraces=normalized.map(t=>({...t,points:t.points.slice(Math.max(0,lowerBound(t.ts,view.from)-1),lowerBound(t.ts,view.to)+1)}));
  const numbers=visibleCandles.flatMap(p=>[p.low,p.high]);for(const t of visibleTraces)if(t.autoscale!==false||!ordered.length)for(const p of t.points)if(p.value!=null)numbers.push(p.value);
  if(!ordered.length)for(const b of bands)for(const p of b.points)if(p.at>=view.from&&p.at<=view.to&&Number.isFinite(p.lower)&&Number.isFinite(p.upper))numbers.push(p.lower,p.upper);
  const logarithmic=logRef.current&&numbers.length>0&&numbers.every(v=>v>0),transformValue=(v:number)=>logarithmic?Math.log(v):v,restore=(v:number)=>logarithmic?Math.exp(v):v;
  let [lo,hi]=numericDomain(numbers.map(transformValue),!ordered.length&&visibleTraces.some(t=>t.type==="histogram"));if(valueBounds&&!logarithmic){lo=Math.max(valueBounds[0],lo);hi=Math.min(valueBounds[1],hi);if(hi<=lo)[lo,hi]=valueBounds;}if(!autoRef.current&&fixedDomain.current?.log===logarithmic){lo=fixedDomain.current.lo;hi=fixedDomain.current.hi;}else fixedDomain.current={log:logarithmic,lo,hi};const center=(lo+hi)/2,ys=(hi-lo)/yZoom.current;lo=center-ys/2+yPan.current*ys;hi=center+ys/2+yPan.current*ys;
  const y=(value:number)=>top+(hi-transformValue(value))/(hi-lo)*ph;
  const T={x,y,at:(px:number)=>view.from+px/pw*span,value:(py:number)=>restore(hi-(py-top)/ph*(hi-lo)),w:pw,h:ph,top};transform.current=T;
  // Resolve under the *current* pointer when data or geometry change too: a
  // stationary cursor over a restored historical candle must not stay "missing".
  if(!mini && (controls||sync||onHover)) {
   const p=pointer.current,next=p&&p.x>=0&&p.x<=pw&&p.y>=top&&p.y<=top+ph?targetAt(p.x):null;
   const prev=lastCursor.current,changed=prev.target?.at!==next?.at||prev.target?.hit!==next?.hit;
   if(changed){prev.target=next;if(controls)setHover(next);if(sync)ch.setChartHoverTime(next?.at??null);}
   if(onHover){const value=next?.hit&&chartObservation(next,ix.times,ix.candleTimes,ix.candles,normalized).hasValue?next.at:null;
    if(prev.observationAt!==value){prev.observationAt=value;onHover(value);}}
  }
  ctx.font="10px ui-monospace, SFMono-Regular, monospace";ctx.lineWidth=1;
  if(!mini){ctx.strokeStyle=theme.grid??"#ffffff09";ctx.fillStyle="#778397";ctx.textAlign="left";for(const tick of niceTicks(lo,hi,Math.max(2,Math.floor(ph/60)))){const py=top+(hi-tick)/(hi-lo)*ph;ctx.beginPath();ctx.moveTo(0,py+.5);ctx.lineTo(pw,py+.5);ctx.stroke();ctx.fillText(fmt(restore(tick)),pw+7,py+3);}
   const count=Math.max(1,Math.floor(pw/150));for(let i=0;i<=count;i++){const px=i/count*pw,at=view.from+i/count*span;ctx.beginPath();ctx.moveTo(px+.5,top);ctx.lineTo(px+.5,top+ph);ctx.stroke();if(!hideTimeAxis&&(pw>=170||i===count)){ctx.textAlign=i===0?"left":i===count?"right":"center";ctx.fillText(clock(at),px,h-8);}}ctx.textAlign="left";ctx.strokeStyle="#ffffff12";ctx.beginPath();ctx.moveTo(pw+.5,0);ctx.lineTo(pw+.5,h);ctx.stroke();
  }
  ctx.save();ctx.beginPath();ctx.rect(0,top,pw,ph);ctx.clip();
  if(sessionHours&&!mini&&ix.times.length){
   const key=[view.from,view.to,pw,sessionRu].join("|");
   if(sessionCache.current?.key!==key)sessionCache.current={key,segments:visibleSessions(view.from,view.to,pw,sessionRu)};
   paintSessions(ctx,sessionCache.current.segments,top,ph);
  }
  if(map)drawLiquidationMap(ctx,map,x,y,pw,top+ph,mapMode,1,mapOpacity);
  for(const strip of strips){if(strip.at>=view.from-ix.step&&strip.at<=view.to){ctx.fillStyle=strip.color;ctx.fillRect(x(strip.at),top+ph-5,Math.max(1,ix.step/span*pw),4);}}
  for(const line of priceLines){const py=y(line.value);if(py>=top&&py<=top+ph){const x0=line.from!=null?Math.max(0,x(line.from)):0,x1=line.to!=null?Math.min(pw,x(line.to)):pw;if(x1<=x0)continue;ctx.strokeStyle=line.color;ctx.setLineDash(line.solid?[]:[3,5]);ctx.beginPath();ctx.moveTo(x0,py);ctx.lineTo(x1,py);ctx.stroke();ctx.setLineDash([]);if(line.label){ctx.fillStyle=line.color;ctx.fillText(line.label,line.from!=null?Math.min(pw-90,Math.max(4,x0+4)):42,py-4);}}}
  for(const b of bands){
   if(b.id.startsWith("session:")&&b.points.length===2){
    const [a,z]=b.points,x0=Math.max(0,x(a.at)),x1=Math.min(pw,x(z.at));
    if(x1>x0){ctx.fillStyle=b.color;ctx.fillRect(x0,y(a.upper),x1-x0,y(a.lower)-y(a.upper));}
    continue;
   }
   const bandStep=sampleStep(b.points.map(p=>p.at));let segment:{at:number;lower:number;upper:number}[]=[];const flush=()=>{if(segment.length<2){segment=[];return;}ctx.fillStyle=b.color;ctx.beginPath();segment.forEach((p,i)=>i?ctx.lineTo(x(p.at),y(p.upper)):ctx.moveTo(x(p.at),y(p.upper)));segment.slice().reverse().forEach(p=>ctx.lineTo(x(p.at),y(p.lower)));ctx.closePath();ctx.fill();segment=[];};for(const p of b.points){if(p.at<view.from||p.at>view.to||!Number.isFinite(p.lower)||!Number.isFinite(p.upper)){flush();continue;}if(segment.length&&p.at-segment[segment.length-1].at>bandStep*1.8)flush();segment.push(p);}flush();}
  // Volume by price behind the candles, anchored to the right edge like a visible-range profile.
  if(!mini&&profile!=="off"){
   let p:RangeProfile|null=null,caption="";
   if(profile==="all"&&allTimeCandles?.length){if(allTimeCache.current?.src!==allTimeCandles)allTimeCache.current={src:allTimeCandles,value:profileFromCandles(allTimeCandles,-Infinity,Infinity,{rows:2000})};p=allTimeCache.current.value;caption=`VP · ${allTimeCandles.length?`since ${day(allTimeCandles[0].at)}`:""}`;}
   else if(profile==="visible"){const tailBar=ix.candles.at(-1),key=`${view.from}|${view.to}|${ix.candles.length}|${tailBar?.high}|${tailBar?.low}|${tailBar?.close}|${tailBar?.volume}|${Math.round(ph)}`;/* A bar that opens exactly at the right edge is not on screen. */if(profileCache.current?.key!==key)profileCache.current={key,value:profileFromCandles(ix.candles,view.from,view.to-1,{rows:Math.max(24,Math.round(ph/3))})};p=profileCache.current.value;caption="VP · visible range";}
   if(p&&p.rows.length&&p.maxRow>0){
    const rows=pixelRows(p,y,rowPixels(p,y),top,top+ph),maxBand=Math.max(...rows.map(r=>r.up+r.down)),width=profilePixels(pw,profileWidth),x1=pw-2;
    for(const r of rows){const up=r.up/maxBand*width,down=r.down/maxBand*width,alpha=r.poc?.75:r.inValue?.32:.16;ctx.fillStyle=`rgba(38,119,254,${alpha})`;ctx.fillRect(x1-up-down,r.y0,up,Math.max(1,r.y1-r.y0-1));ctx.fillStyle=`rgba(240,70,90,${alpha})`;ctx.fillRect(x1-down,r.y0,down,Math.max(1,r.y1-r.y0-1));}
    if(p.poc!=null){const py=y(p.poc);ctx.strokeStyle="#e5b66b88";ctx.setLineDash([2,4]);ctx.beginPath();ctx.moveTo(0,py);ctx.lineTo(pw,py);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="#e5b66b";ctx.textAlign="right";ctx.fillText(`POC ${fmt(p.poc)}`,x1-width-6,py-3);}
    ctx.fillStyle="#7d8aa0";ctx.textAlign="right";ctx.fillText(`${caption} · ${qty(p.total)}`,x1,top+11);ctx.textAlign="left";
   }
  }
  const bw=Math.max(1,Math.min(24,ix.candleStep/span*pw*.68));
  for(const p of visibleCandles){const px=x(p.at),color=p.close>=p.open?(theme.up??"#4b92f2"):(theme.down??"#d76682");ctx.fillStyle=color;ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(px,y(p.high));ctx.lineTo(px,y(p.low));ctx.stroke();ctx.fillRect(px-bw/2,Math.min(y(p.open),y(p.close)),bw,Math.max(1,Math.abs(y(p.close)-y(p.open))));if(p.volume!=null&&p.volume>0){ctx.globalAlpha=.22;const vh=p.volume/maxVolume*ph*.16;ctx.fillRect(px-bw/2,top+ph-vh,bw,vh);ctx.globalAlpha=1;}}
  flow?.paint(ctx,{from:view.from,to:view.to,top,w:pw,h:ph,x,y,pointerY:pointer.current && pointer.current.x>=0 && pointer.current.x<=pw ? pointer.current.y : null});
  for(const t of visibleTraces){ctx.strokeStyle=t.color;ctx.fillStyle=t.color;ctx.lineWidth=t.width??1.3;ctx.setLineDash(t.type==="histogram"?[]:t.dash??[]);if(t.type==="histogram"){const bw=Math.max(1,Math.min(18,t.step/span*pw*.75)),zero=y(0);for(const p of t.points)if(p.value!=null){ctx.globalAlpha=.75;ctx.fillRect(x(p.at)-bw/2,Math.min(zero,y(p.value)),bw,Math.max(1,Math.abs(zero-y(p.value))));}ctx.globalAlpha=1;}else{let segment:NativePoint[]=[];const flush=()=>{if(!segment.length)return;ctx.beginPath();segment.forEach((p,i)=>i?ctx.lineTo(x(p.at),y(p.value!)):ctx.moveTo(x(p.at),y(p.value!)));ctx.stroke();if(t.type==="area"&&segment.length>1){ctx.lineTo(x(segment.at(-1)!.at),top+ph);ctx.lineTo(x(segment[0].at),top+ph);ctx.closePath();ctx.globalAlpha=.12;ctx.fill();ctx.globalAlpha=1;}segment=[];};for(const p of t.points){if(p.value==null){flush();continue;}if(segment.length&&p.at-segment.at(-1)!.at>t.step*1.8)flush();segment.push(p);}flush();}}
  ctx.setLineDash([]);ctx.lineWidth=1;
  if(threshold!=null&&Number.isFinite(threshold)&&(!logarithmic||threshold>0)){ctx.strokeStyle="#d7ae64aa";ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(0,y(threshold));ctx.lineTo(pw,y(threshold));ctx.stroke();ctx.setLineDash([]);}
  for(const at of markers){if(at<view.from||at>view.to)continue;const p=visibleTraces[0]?.points.find(p=>p.at===at);ctx.fillStyle="#e5b66b";ctx.beginPath();ctx.arc(x(at),p?.value!=null?y(p.value)-7:top+7,2.5,0,Math.PI*2);ctx.fill();}
  if(selection){ctx.fillStyle="#4b92f22a";ctx.fillRect(x(selection.from),top,x(selection.to)-x(selection.from),ph);}
  if(measureDraft.current){ctx.fillStyle="#4b92f21c";ctx.fillRect(x(measureDraft.current.from),top,x(measureDraft.current.to)-x(measureDraft.current.from),ph);}
  if(enableDrawing){const data:DrawingData={candles:ordered,profile:profileFor};ctx.save();ctx.translate(0,top);draw.render(ctx,{...T,y:v=>y(v)-top,value:py=>T.value(py+top)},data);ctx.restore();}
  if(linkedAt.current!==null&&!mini&&!(pointer.current&&pointer.current.x<pw)){const sx=x(linkedAt.current);if(sx>=0&&sx<=pw){ctx.strokeStyle="#788da977";ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(sx,top);ctx.lineTo(sx,top+ph);ctx.stroke();ctx.setLineDash([]);}}
  // Newest bar: a short pulse on each print while the live feed moves it.
  if(tail&&liveRef.current&&!mini){const age=now-anim.current.tickAt;if(age<700){const r=3+age/700*9,py=y(tail.close);ctx.strokeStyle=tail.close>=tail.open?(theme.up??"#4b92f2"):(theme.down??"#d76682");ctx.globalAlpha=1-age/700;ctx.beginPath();ctx.arc(x(tail.at),py,r,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;animating=true;}}
  const mouse=pointer.current,cursorTool=enableDrawing?draw.tool:"crosshair";
  if(mouse&&!mini&&mouse.x<pw&&mouse.y>=top&&mouse.y<=top+ph){if(cursorTool==="dot"){ctx.fillStyle="#bbd0ee";ctx.beginPath();ctx.arc(mouse.x,mouse.y,2.5,0,Math.PI*2);ctx.fill();}else if(cursorTool!=="move"){ctx.setLineDash([3,4]);ctx.strokeStyle="#788da977";ctx.beginPath();ctx.moveTo(mouse.x,top);ctx.lineTo(mouse.x,top+ph);ctx.moveTo(0,mouse.y);ctx.lineTo(pw,mouse.y);ctx.stroke();ctx.setLineDash([]);}}
  ctx.restore();
  if(!mini){
   const tailTrace=visibleTraces[0]?.points.findLast(p=>p.value!=null&&x(p.at)>=0&&x(p.at)<=pw);const target=tail?.close??tailTrace?.value;const color=tail?(tail.close>=tail.open?(theme.up??"#4b92f2"):(theme.down??"#d76682")):(visibleTraces[0]?.color??"#4b92f2");
   if(target!=null&&lastLabel){
    // The price label glides to each new print instead of jumping (footprint behaviour).
    const a=anim.current;if(a.shown==null||!liveRef.current||Math.abs(target-a.shown)>Math.abs(target)*.02)a.shown=target;else{a.shown+=(target-a.shown)*Math.min(1,dt/90);if(Math.abs(target-a.shown)>Math.abs(target)*1e-7)animating=true;else a.shown=target;}
    const value=a.shown,py=y(value);if(py>=top&&py<=top+ph){ctx.strokeStyle=color;ctx.globalAlpha=.3;ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(0,py);ctx.lineTo(pw,py);ctx.stroke();ctx.globalAlpha=1;ctx.setLineDash([]);ctx.fillStyle=color;ctx.fillRect(pw,py-8,gutter,16);ctx.fillStyle="#07111f";ctx.fillText(fmt(liveRef.current?target:value),pw+6,py+3);}
   }
   if(mouse){ctx.fillStyle="#1b2a40";ctx.fillRect(pw,mouse.y-9,gutter,18);ctx.fillStyle="#bbd0ee";ctx.fillText(fmt(T.value(mouse.y)),pw+6,mouse.y+3);}
      const crossAt=linkedAt.current??(mouse&&mouse.x<pw?T.at(mouse.x):null);
      if(crossAt!=null&&!hideTimeAxis&&bottom>0){const cx=x(crossAt);if(cx>=0&&cx<=pw){const label=`${clock(crossAt)}`,tw=ctx.measureText(label).width+12,lx=Math.max(0,Math.min(pw-tw,cx-tw/2));ctx.fillStyle="#1b2a40";ctx.fillRect(lx,h-bottom+2,tw,bottom-4);ctx.fillStyle="#bbd0ee";ctx.fillText(label,lx+6,h-9);}}
   ctx.fillStyle="#465872";ctx.font="9px ui-monospace,monospace";ctx.fillText("Workbench",8,h-bottom-5);
  }
  if(animating)schedule();
 };
 const paintRef=useRef(paint);paintRef.current=paint;
 // The stored research cursor is a past selection, not a navigation command.
 // Replacing candle arrays during backfill must never replay it or re-center a drag.
 const researchSelection=useRef<(time:number)=>void>(()=>{});
 researchSelection.current=(time:number)=>{
   sharedAt.current=time;
   const ix=dataIndex(),range=active();
   if(!drag.current&&time>=ix.first&&time<=ix.last&&(time<range.from||time>range.to)){
     const half=(range.to-range.from)/2;updateView({from:time-half,to:time+half});
   }
   schedule();
 };
 

 useEffect(()=>{schedule();},[normalized,ordered,bands,priceLines,strips,valueBounds,threshold,markers,map,mapMode,mapOpacity,theme.background,theme.grid,theme.up,theme.down,selection,profile,allTimeCandles,profileWidth,clock,sessionHours,sessionRu,draw.tool,schedule]);
 // Reset the handle so a remount (StrictMode, Activity) can schedule again.
 useEffect(()=>()=>{cancelAnimationFrame(frame.current);frame.current=0;},[]);
 /** Slide the view by `delta` ms; the width stays, the data edges (plus a little air) are the limit. */
 const lockPriceForPan=()=>{if(autoRef.current){autoRef.current=false;setAutoScale(false);}};
 const panBy=(delta:number)=>{const ix=dataIndex(),v=active(),next=panRange(v,delta,ix.first,ix.last,Math.max(ix.step*3,(v.to-v.from)*.25));if(next.from!==v.from){lockPriceForPan();updateView(next);}};
 const zoomAround=(anchor:number,factor:number)=>{const ix=dataIndex();updateView(zoomRange(active(),anchor,factor,ix.step*5,Math.max(ix.step*20,(ix.last-ix.first)*4)));};
 useEffect(()=>{const el=canvas.current;if(!el||mini)return;const wheel=(event:WheelEvent)=>{event.preventDefault();const rect=el.getBoundingClientRect(),t=transform.current;if(!t)return;setChartInteracting(true);const sideways=Math.abs(event.deltaX)>Math.abs(event.deltaY)||event.shiftKey&&event.deltaY!==0&&event.deltaX===0;if(sideways&&event.clientX-rect.left<=t.w){const v=active();panBy((event.deltaX||event.deltaY)/t.w*(v.to-v.from));setChartInteracting(false);return;}if(event.clientX-rect.left>t.w){autoRef.current=false;setAutoScale(false);yZoom.current=Math.min(20,Math.max(.05,yZoom.current*Math.exp(-event.deltaY*.003)));schedule();}else zoomAround(t.at(event.clientX-rect.left),Math.exp(event.deltaY*.0015));setChartInteracting(false);};el.addEventListener("wheel",wheel,{passive:false});return()=>el.removeEventListener("wheel",wheel);});
 function locate(e:ReactPointerEvent<HTMLCanvasElement>){const rect=e.currentTarget.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top};}
 /** Plot coordinates for the drawing layer (its y starts at the plot's top edge). */
 const plotTransform=():DrawTransform|null=>{const t=transform.current;if(!t)return null;return {...t,y:v=>t.y(v)-t.top,value:py=>t.value(py+t.top)};};
 const plotPoint=(p:{x:number;y:number})=>({x:p.x,y:p.y-(transform.current?.top??0)});
 const targetAt=(px:number):ChartTarget|null=>{
  const t=transform.current;if(!t||px<0||px>t.w)return null;
  return chartTarget(dataIndex().times,t.at(px),cursorInterval??live?.interval??null,Math.abs(t.at(1)-t.at(0)));
 };
 function move(e:ReactPointerEvent<HTMLCanvasElement>){const p=locate(e),t=transform.current;if(!t)return;pointer.current=p;
  if(enableDrawing&&!drag.current){const T=plotTransform();if(T&&draw.move(plotPoint(p),T,e)){schedule();return;}}
  const d=drag.current;if(d){if(d.measure){measureDraft.current={from:Math.min(d.start,t.at(p.x)),to:Math.max(d.start,t.at(p.x))};}else if(d.axis){autoRef.current=false;setAutoScale(false);yZoom.current=Math.min(20,Math.max(.05,yZoom.current*Math.exp((p.y-d.y)*.004)));d.y=p.y;}else{if(Math.hypot(p.x-d.x,p.y-d.y)<2)return;lockPriceForPan();const delta=(p.x-d.x)/t.w*(d.range.to-d.range.from);{const ix=dataIndex();updateView(panRange(d.range,-delta,ix.first,ix.last,Math.max(ix.step*3,(d.range.to-d.range.from)*.25)));}if(Math.abs(p.y-d.y)>3){autoRef.current=false;setAutoScale(false);yPan.current=d.pan+(p.y-d.y)/t.h;}}}schedule();}
 function down(e:ReactPointerEvent<HTMLCanvasElement>){const t=transform.current;if(!t||mini||e.button!==0)return;e.preventDefault();e.currentTarget.focus({preventScroll:true});const p=locate(e);e.currentTarget.setPointerCapture(e.pointerId);setChartInteracting(true);
  if(enableDrawing&&!spaceHand.current&&p.x<=t.w&&p.y>=t.top&&p.y<=t.top+t.h){const T=plotTransform();if(T&&draw.down(plotPoint(p),T,e,{candles:dataIndex().candles,profile:profileFor})){schedule();return;}}
  drag.current={...p,range:active(),pan:yPan.current,axis:p.x>t.w,start:t.at(p.x),measure:selectMode&&!spaceHand.current&&p.x<=t.w};}
 function up(e:ReactPointerEvent<HTMLCanvasElement>){const d=drag.current,t=transform.current;
  if(enableDrawing&&!d){const T=plotTransform();if(T&&draw.up(plotPoint(locate(e)),T,e)){setChartInteracting(false);schedule();if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);return;}}
  if(d&&t){if(d.measure){const end=t.at(locate(e).x);onRangeSelect?.(Math.min(d.start,end),Math.max(d.start,end));}else if(Math.hypot(locate(e).x-d.x,locate(e).y-d.y)<3){const p=locate(e),target=p.y>=t.top&&p.y<=t.top+t.h?targetAt(p.x):null,ix=dataIndex();if(target?.hit&&chartObservation(target,ix.times,ix.candleTimes,ix.candles,normalized).hasValue){onPointClick?.(target.at);}}}
  drag.current=null;measureDraft.current=null;setChartInteracting(false);schedule();if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}
 const resetScale=()=>{autoRef.current=true;setAutoScale(true);yZoom.current=1;yPan.current=0;};
 const fit=()=>{resetScale();const ix=dataIndex();if(ix.times.length)updateView({from:ix.first-ix.step*.5,to:ix.last+ix.step*2});};
 const hasData=observationCount>0;
 const logAllowed=useMemo(()=>ordered.every(p=>!validCandle(p)||p.low>0)&&normalized.every(t=>t.points.every(p=>p.value==null||p.value>0)),[ordered,normalized]);
 // The empty-state text waits: a chart that is still loading shows its loader, not a claim that nothing exists.
 const [waited,setWaited]=useState(false);
 useEffect(()=>{if(hasData){setWaited(false);return;}const id=window.setTimeout(()=>setWaited(true),8000);return()=>window.clearTimeout(id);},[hasData]);
 const ix=dataIndex(),view=active();
 const drawingCursor=enableDrawing&&isDrawingTool(draw.tool)?"crosshair":enableDrawing&&draw.tool==="move"?"default":enableDrawing&&draw.tool==="dot"?"none":enableDrawing&&!isCursorTool(draw.tool)?"pointer":"crosshair";
 return <div className={`native-chart relative min-w-0 overflow-hidden bg-[#070b12] ${fill?"flex h-full min-h-0 flex-col":""}`} data-chart-engine="workbench-native" data-view-from={view.from} data-view-to={view.to}>
  {controls&&<ChartObservationLegend observation={chartObservation(hover,ix.times,ix.candleTimes,ix.candles,normalized)} inset={inset} title={title} stream={Boolean(live&&liveRef.current)} following={Boolean(live&&liveRef.current&&following&&observationCount>0)}/>}
  <div ref={host} className={`relative min-h-0 w-full ${fill?"flex-1":""}`} style={fill?undefined:{height}}><canvas ref={canvas} className="block h-full w-full touch-none outline-none" role="img" aria-label={`${title??"Workbench chart"}; ${observationCount} observations. Drag to pan, wheel to zoom.`} style={{cursor:drag.current&&!drag.current.measure?"grabbing":drawingCursor,width:inset?`calc(100% - ${inset}px)`:"100%",marginLeft:inset}} tabIndex={mini?-1:0} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={()=>{if(!drag.current&&!draw.busy()){pointer.current=null;lastCursor.current={target:null,observationAt:null};setHover(null);onHover?.(null);if(sync)ch.setChartHoverTime(null);schedule();}}} onDoubleClick={()=>{if(enableDrawing&&draw.dblclick()){schedule();return;}fit();}} onKeyUp={e=>{if(e.code==="Space"){spaceHand.current=false;e.preventDefault();}}} onBlur={()=>{spaceHand.current=false;drag.current=null;setChartInteracting(false);}} onKeyDown={e=>{if(enableDrawing&&draw.key(e)){e.preventDefault();schedule();return;}if(e.code==="Space"){spaceHand.current=true;e.preventDefault();}else if(e.key==="Escape"){drag.current=null;setChartInteracting(false);}else if(e.key==="Home"){fit();e.preventDefault();}else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){const v=active();panBy((v.to-v.from)*(e.shiftKey?.5:.1)*(e.key==="ArrowLeft"?-1:1));e.preventDefault();}else if(e.key==="+"||e.key==="="||e.key==="-"){const v=active();zoomAround((v.from+v.to)/2,e.key==="-"?1.25:.8);e.preventDefault();}}}/>{controls&&!mini&&<span ref={densityLabel} hidden className="pointer-events-none absolute bottom-7 right-[82px] rounded bg-[#0b111deb] px-1 text-[9px] text-slate-400">{sessionRu?"На пиксель: OHLC · пик объёма":"Per pixel: OHLC · peak volume"}</span>}{controls&&!mini&&<ChartNavigation drawing={toolbarW>0} following={following} log={log} logAllowed={logAllowed} auto={autoScale} onAuto={()=>{const next=!autoRef.current;autoRef.current=next;setAutoScale(next);yZoom.current=1;yPan.current=0;schedule();}} onLog={()=>{logRef.current=!logRef.current;setLog(logRef.current);resetScale();schedule();}} onZoom={factor=>{const v=active();zoomAround((v.from+v.to)/2,factor);}} onPan={direction=>{const v=active();panBy((v.to-v.from)*.2*direction);}} onFit={fit} onLive={()=>{resetScale();const ix=dataIndex();updateView({from:ix.times[Math.max(0,ix.times.length-150)]??ix.first,to:ix.last+ix.step*3},true);}}/>}{!hasData&&!mini&&waited&&<div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-ui-xs text-white/30">Waiting for source observations</div>}{enableDrawing&&<><ChartDrawingToolbar ctl={draw}/><DrawingFavoritesBar ctl={draw}/><DrawingInspector ctl={draw}/></>}</div>
 </div>;
}
