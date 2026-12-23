"use client";
import { chartStorage } from "@/offline/chartStorage";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {lowerBound,validCandle,type NativeCandle,type NativeTool} from "@/lib/chart/nativeMath";
import {drawNativeDrawing,hitDrawing,type DrawingAnchor,type DrawingData,type NativeDrawing} from "@/lib/chart/nativeDrawing";
import {TOOLS,TOOL_GROUPS,hotkeyTool,isCursorTool,isDrawingTool,isTransientTool,isVolumeTool} from "@/lib/chart/drawingTools";

/** Screen ↔ data mapping of a chart's plot area, as the chart drew it last. */
export type DrawTransform={x:(at:number)=>number;y:(value:number)=>number;at:(px:number)=>number;value:(py:number)=>number;w:number;h:number};
export type MagnetMode="weak"|"strong";
export type HideMode={drawings:boolean;volume:boolean};
type Pointer={x:number;y:number};
type PointerLike={shiftKey?:boolean;ctrlKey?:boolean};
type Gesture=
 |{mode:"pending"|"drag"|"click";tool:NativeTool;points:DrawingAnchor[];start:Pointer}
 |{mode:"freehand";tool:NativeTool;points:DrawingAnchor[]}
 |{mode:"edit";id:string;part:"body"|number;start:DrawingAnchor;original:DrawingAnchor[];moved:boolean};
type Prefs={choice:Record<string,NativeTool>;favorites:NativeTool[];magnet:MagnetMode;collapsed:boolean;favBar:{x:number;y:number}};

const PREFS_KEY="workbench.chart.toolbar.v1";
const DRAWINGS_KEY="workbench.chart.drawings.v2:";
const MAX_DRAWINGS=500;
const DEFAULT_PREFS:Prefs={choice:{},favorites:["trendline","horizontal","fixedrangevp","anchoredvwap"],magnet:"weak",collapsed:false,favBar:{x:56,y:8}};
const uid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);

function readPrefs():Prefs{try{const raw=chartStorage.getItem(PREFS_KEY);if(!raw)return DEFAULT_PREFS;const p=JSON.parse(raw) as Partial<Prefs>;return {...DEFAULT_PREFS,...p,favorites:Array.isArray(p.favorites)?p.favorites.filter(t=>t in TOOLS):DEFAULT_PREFS.favorites};}catch{return DEFAULT_PREFS;}}
function writePrefs(p:Prefs){try{chartStorage.setItem(PREFS_KEY,JSON.stringify(p));}catch{/* storage blocked */}}
export function readDrawings(key:string|null|undefined):NativeDrawing[]{
 if(!key)return [];
 try{const raw=chartStorage.getItem(DRAWINGS_KEY+key);const list=raw?JSON.parse(raw):[];return Array.isArray(list)?list.filter((d:NativeDrawing)=>d&&d.tool in TOOLS&&Array.isArray(d.points)&&d.points.every(p=>Number.isFinite(p.at)&&Number.isFinite(p.value))).map((d:NativeDrawing)=>({...d,id:d.id??uid()})).slice(-MAX_DRAWINGS):[];}catch{return [];}
}
function writeDrawings(key:string|null|undefined,list:NativeDrawing[]){if(!key)return;try{if(list.length)chartStorage.setItem(DRAWINGS_KEY+key,JSON.stringify(list.slice(-MAX_DRAWINGS)));else chartStorage.removeItem(DRAWINGS_KEY+key);}catch{/* storage blocked or full */}}

/** Nearest bar's OHLC: `strong` always snaps, `weak` only within 14 px of a price. */
export function snapAnchor(anchor:DrawingAnchor,candles:NativeCandle[],mode:MagnetMode|null,T?:Pick<DrawTransform,"y">):DrawingAnchor{
 if(!mode||!candles.length)return anchor;
 const times=candles.map(c=>c.at);let i=lowerBound(times,anchor.at);
 if(i>=candles.length||(i>0&&anchor.at-times[i-1]<times[i]-anchor.at))i=Math.max(0,i-1);
 const c=candles[i];if(!c||!validCandle(c))return anchor;
 const value=[c.open,c.high,c.low,c.close].sort((a,b)=>Math.abs(a-anchor.value)-Math.abs(b-anchor.value))[0];
 if(mode==="weak"&&T&&Math.abs(T.y(value)-T.y(anchor.value))>14)return {...anchor,at:c.at};
 return {at:c.at,value};
}

/**
 * Drawing state and pointer logic shared by the price chart and the footprint: tool choice per
 * group, favourites, magnet, stay-in-drawing, lock, hide/remove, selection and editing of a
 * drawing, undo/redo and per-symbol persistence. The chart owns the canvas and forwards pointer
 * events in plot coordinates; a handler returning true has taken the gesture.
 */
export function useChartDrawings({storageKey,candles,invalidate,onZoom}:{storageKey?:string|null;candles:()=>NativeCandle[];invalidate:()=>void;onZoom?:(from:number,to:number)=>void}){
 const [tool,setToolState]=useState<NativeTool>("crosshair");
 const [cursor,setCursor]=useState<NativeTool>("crosshair");
 const [drawings,setDrawingsState]=useState<NativeDrawing[]>([]);
 const [selected,setSelected]=useState<string|null>(null);
 const [stay,setStay]=useState(false),[locked,setLocked]=useState(false),[magnetOn,setMagnetOn]=useState(false);
 const [hide,setHide]=useState<HideMode>({drawings:false,volume:false});
 const [prefs,setPrefsState]=useState<Prefs>(DEFAULT_PREFS);
 const [history,setHistory]=useState<{undo:NativeDrawing[][];redo:NativeDrawing[][]}>({undo:[],redo:[]});
 const [placing,setPlacing]=useState(false);
 const gesture=useRef<Gesture|null>(null),pointer=useRef<Pointer|null>(null),measure=useRef<NativeDrawing|null>(null);
 const live=useRef({tool,cursor,drawings,selected,stay,locked,magnetOn,hide,prefs});
 live.current={tool,cursor,drawings,selected,stay,locked,magnetOn,hide,prefs};
 const invalidateRef=useRef(invalidate);invalidateRef.current=invalidate;
 const candlesRef=useRef(candles);candlesRef.current=candles;
 const zoomRef=useRef(onZoom);zoomRef.current=onZoom;
 const [loadedKey,setLoadedKey]=useState<string|null|undefined>(undefined);

 useEffect(()=>{setPrefsState(readPrefs());},[]);
 useEffect(()=>{setLoadedKey(storageKey);setDrawingsState(readDrawings(storageKey));setSelected(null);setHistory({undo:[],redo:[]});gesture.current=null;measure.current=null;invalidateRef.current();},[storageKey]);
 useEffect(()=>{if(loadedKey===storageKey)writeDrawings(storageKey,drawings);invalidateRef.current();},[drawings,storageKey,loadedKey]);
 useEffect(()=>{invalidateRef.current();},[selected,hide,tool]);

 const updatePrefs=useCallback((patch:Partial<Prefs>)=>setPrefsState(p=>{const next={...p,...patch};writePrefs(next);return next;}),[]);
 const commit=useCallback((next:NativeDrawing[])=>{const prior=live.current.drawings;setHistory(h=>({undo:[...h.undo.slice(-99),prior],redo:[]}));setDrawingsState(next.slice(-MAX_DRAWINGS));},[]);
 const setTool=useCallback((next:NativeTool)=>{
  gesture.current=null;setPlacing(false);measure.current=null;
  if(isCursorTool(next))setCursor(next);
  const group=TOOL_GROUPS.find(g=>g.tools.includes(next));if(group&&group.id!=="cursors")updatePrefs({choice:{...live.current.prefs.choice,[group.id]:next}});
  setToolState(next);if(isDrawingTool(next))setSelected(null);invalidateRef.current();
 },[updatePrefs]);
 /** Clicking the active drawing tool again drops back to the cursor, as on CoinGlass/TradingView. */
 const pickTool=useCallback((next:NativeTool)=>{if(next===live.current.tool&&!isCursorTool(next))setTool(live.current.cursor);else setTool(next);},[setTool]);
 const finishTool=useCallback(()=>{if(!live.current.stay)setTool(live.current.cursor);},[setTool]);
 const magnetMode=(ev?:PointerLike):MagnetMode|null=>{const on=live.current.magnetOn!==Boolean(ev?.ctrlKey);return on?live.current.prefs.magnet:null;};
 const anchorAt=(p:Pointer,T:DrawTransform,ev?:PointerLike)=>snapAnchor({at:T.at(p.x),value:T.value(p.y)},candlesRef.current(),magnetMode(ev),T);
 const add=useCallback((d:NativeDrawing)=>{const item={...d,id:uid()};commit([...live.current.drawings,item]);if(["text","callout","pricenote"].includes(d.tool))setSelected(item.id);finishTool();},[commit,finishTool]);
 const visible=(d:NativeDrawing)=>!d.hidden&&!(isVolumeTool(d.tool)?live.current.hide.volume:live.current.hide.drawings);
 const hitTest=(p:Pointer,T:DrawTransform,data:DrawingData)=>{const list=live.current.drawings;for(let i=list.length-1;i>=0;i--){const d=list[i];if(!visible(d))continue;const part=hitDrawing(d,p.x,p.y,T.x,T.y,T.w,T.h,data);if(part!=null)return {d,part};}return null;};

 const finishPoints=useCallback((g:{tool:NativeTool;points:DrawingAnchor[]})=>{
  gesture.current=null;setPlacing(false);
  if(g.tool==="zoom"){const [a,b]=g.points;if(a&&b&&Math.abs(b.at-a.at)>0)zoomRef.current?.(Math.min(a.at,b.at),Math.max(a.at,b.at));finishTool();invalidateRef.current();return;}
  if(g.tool==="measure"){measure.current={tool:"measure",points:g.points};finishTool();invalidateRef.current();return;}
  const points=TOOLS[g.tool].points===-2?g.points:g.points.slice(0,Math.max(1,TOOLS[g.tool].points));
  add({tool:g.tool,points,...(["text","callout","pricenote"].includes(g.tool)?{text:g.tool==="callout"?"Comment":g.tool==="text"?"Text":""}:{})});
 },[add,finishTool]);

 const down=useCallback((p:Pointer,T:DrawTransform,ev:PointerLike={},data:DrawingData={}):boolean=>{
  pointer.current=p;const s=live.current,g=gesture.current;
  if(measure.current&&!g){measure.current=null;invalidateRef.current();if(!isDrawingTool(s.tool))return false;}
  if(g&&g.mode==="click"){const anchor=anchorAt(p,T,ev);g.points=[...g.points,anchor];const need=TOOLS[g.tool].points;if(need>0&&g.points.length>=need)finishPoints(g);invalidateRef.current();return true;}
  if(s.tool==="remover"){const hit=hitTest(p,T,data);if(hit&&!hit.d.locked)commit(s.drawings.filter(d=>d.id!==hit.d.id));return true;}
  if(isCursorTool(s.tool)&&ev.shiftKey){gesture.current={mode:"pending",tool:"measure",points:[anchorAt(p,T,ev)],start:p};return true;}
  if(isDrawingTool(s.tool)){
   if(s.locked&&!isTransientTool(s.tool))return false;
   const anchor=anchorAt(p,T,ev),need=TOOLS[s.tool].points;
   if(need===-1){gesture.current={mode:"freehand",tool:s.tool,points:[anchor]};return true;}
   if(need===1){finishPoints({tool:s.tool,points:[anchor]});return true;}
   gesture.current={mode:"pending",tool:s.tool,points:[anchor],start:p};setPlacing(true);invalidateRef.current();return true;
  }
  if(!s.locked){const hit=hitTest(p,T,data);if(hit){setSelected(hit.d.id!);if(!hit.d.locked)gesture.current={mode:"edit",id:hit.d.id!,part:hit.part,start:{at:T.at(p.x),value:T.value(p.y)},original:hit.d.points,moved:false};return true;}}
  if(s.selected){setSelected(null);}
  return false;
 },[commit,finishPoints]);

 const move=useCallback((p:Pointer,T:DrawTransform,ev:PointerLike={}):boolean=>{
  pointer.current=p;const g=gesture.current;if(!g)return false;
  if(g.mode==="freehand"){g.points=[...g.points.slice(-2046),{at:T.at(p.x),value:T.value(p.y)}];invalidateRef.current();return true;}
  if(g.mode==="edit"){
   const now={at:T.at(p.x),value:T.value(p.y)},dAt=now.at-g.start.at,dV=now.value-g.start.value;g.moved=true;
   const list=live.current.drawings.map(d=>{if(d.id!==g.id)return d;
    if(g.part==="body")return {...d,points:g.original.map(a=>({at:a.at+dAt,value:a.value+dV}))};
    const i=g.part,anchor=snapAnchor(now,candlesRef.current(),magnetMode(ev),T),points=[...g.original];
    if((d.tool==="longposition"||d.tool==="shortposition")&&i===2){while(points.length<2)points.push(points[0]);points[2]={at:points[0].at,value:anchor.value};}
    else if((d.tool==="longposition"||d.tool==="shortposition")&&i===0){points[0]=anchor;}
    else points[i]=anchor;
    return {...d,points};});
   setDrawingsState(list);return true;
  }
  if(g.mode==="pending"&&Math.hypot(p.x-g.start.x,p.y-g.start.y)>4)g.mode="drag";
  invalidateRef.current();return true;
 },[]);

 const up=useCallback((p:Pointer,T:DrawTransform,ev:PointerLike={}):boolean=>{
  const g=gesture.current;if(!g)return false;
  if(g.mode==="freehand"){gesture.current=null;if(g.points.length>1)add({tool:g.tool,points:g.points});else finishTool();return true;}
  if(g.mode==="edit"){gesture.current=null;if(g.moved){const prior=live.current.drawings.map(d=>d.id===g.id?{...d,points:g.original}:d);setHistory(h=>({undo:[...h.undo.slice(-99),prior],redo:[]}));}return true;}
  if(g.mode==="drag"){const anchor=anchorAt(p,T,ev);const points=[...g.points,anchor],need=TOOLS[g.tool].points;if(need===2){finishPoints({tool:g.tool,points});}else{gesture.current={mode:"click",tool:g.tool,points,start:p};if(need>0&&points.length>=need)finishPoints({tool:g.tool,points});}return true;}
  if(g.mode==="pending"){gesture.current={...g,mode:"click"};return true;}
  return true;
 },[add,finishPoints,finishTool]);

 /** Double click closes a polyline; otherwise the chart keeps its own double-click (fit). */
 const dblclick=useCallback(()=>{const g=gesture.current;if(g&&g.mode==="click"&&TOOLS[g.tool].points===-2){const points=g.points.filter((p,i,list)=>i===0||p.at!==list[i-1].at||p.value!==list[i-1].value);if(points.length>=2)finishPoints({tool:g.tool,points});else{gesture.current=null;setPlacing(false);}return true;}return Boolean(g);},[finishPoints]);

 const undo=useCallback(()=>setHistory(h=>{const prior=h.undo.at(-1);if(!prior)return h;setDrawingsState(prior);return {undo:h.undo.slice(0,-1),redo:[...h.redo,live.current.drawings]};}),[]);
 const redo=useCallback(()=>setHistory(h=>{const next=h.redo.at(-1);if(!next)return h;setDrawingsState(next);return {undo:[...h.undo,live.current.drawings],redo:h.redo.slice(0,-1)};}),[]);
 const update=useCallback((id:string,patch:Partial<NativeDrawing>)=>commit(live.current.drawings.map(d=>d.id===id?{...d,...patch}:d)),[commit]);
 const remove=useCallback((id:string)=>{commit(live.current.drawings.filter(d=>d.id!==id));if(live.current.selected===id)setSelected(null);},[commit]);
 const clone=useCallback((id:string)=>{const d=live.current.drawings.find(x=>x.id===id);if(!d)return;const shift=(d.points[1]?.at??d.points[0].at)-d.points[0].at||60000;const copy={...d,id:uid(),locked:false,points:d.points.map(p=>({...p,at:p.at+Math.abs(shift)*.2}))};commit([...live.current.drawings,copy]);setSelected(copy.id);},[commit]);
 const removeWhere=useCallback((what:"drawings"|"volume"|"all")=>{const keep=live.current.drawings.filter(d=>d.locked||(what==="drawings"?isVolumeTool(d.tool):what==="volume"?!isVolumeTool(d.tool):false));if(keep.length!==live.current.drawings.length)commit(keep);setSelected(null);},[commit]);
 const toggleFavorite=useCallback((t:NativeTool)=>{const f=live.current.prefs.favorites;updatePrefs({favorites:f.includes(t)?f.filter(x=>x!==t):[...f,t]});},[updatePrefs]);
 const cancel=useCallback(()=>{const busy=Boolean(gesture.current)||Boolean(measure.current)||Boolean(live.current.selected)||!isCursorTool(live.current.tool);gesture.current=null;measure.current=null;setPlacing(false);setSelected(null);if(!isCursorTool(live.current.tool))setTool(live.current.cursor);invalidateRef.current();return busy;},[setTool]);

 const key=useCallback((ev:KeyboardEvent|React.KeyboardEvent):boolean=>{
  const target=ev.target as HTMLElement|null;if(target&&(target.tagName==="INPUT"||target.tagName==="TEXTAREA"))return false;
  const g=gesture.current;
  if(ev.key==="Escape"){if(g&&g.mode==="click"&&TOOLS[g.tool].points===-2&&g.points.length>=2){finishPoints(g);return true;}return cancel();}
  if(ev.key==="Enter"&&g&&g.mode==="click"&&TOOLS[g.tool].points===-2){if(g.points.length>=2)finishPoints(g);return true;}
  if((ev.key==="Delete"||ev.key==="Backspace")&&live.current.selected){remove(live.current.selected);return true;}
  if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==="z"){if(ev.shiftKey)redo();else undo();return true;}
  if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==="y"){redo();return true;}
  const hot=hotkeyTool(ev);if(hot){setTool(hot);return true;}
  return false;
 },[cancel,finishPoints,remove,undo,redo,setTool]);

 /** Draws saved drawings, the one being placed and the ruler, inside the clipped plot. */
 const render=useCallback((ctx:CanvasRenderingContext2D,T:DrawTransform,data:DrawingData={})=>{
  const s=live.current;
  for(const d of s.drawings)if(visible(d))drawNativeDrawing(ctx,d,T.x,T.y,T.w,T.h,{...data,selected:d.id===s.selected});
  const g=gesture.current,p=pointer.current;
  if(g&&g.mode!=="edit"){const points=g.mode==="freehand"?g.points:p&&(g.mode==="drag"||g.mode==="click")?[...g.points,{at:T.at(p.x),value:T.value(p.y)}]:g.points;if(points.length)drawNativeDrawing(ctx,{tool:g.tool,points},T.x,T.y,T.w,T.h,data);}
  if(measure.current)drawNativeDrawing(ctx,measure.current,T.x,T.y,T.w,T.h,data);
 },[]);

 const busy=()=>Boolean(gesture.current);
 const selectedDrawing=useMemo(()=>drawings.find(d=>d.id===selected)??null,[drawings,selected]);
 return {tool,cursor,drawings,selected,selectedDrawing,stay,locked,magnetOn,hide,prefs,placing,canUndo:history.undo.length>0,canRedo:history.redo.length>0,
  setTool,pickTool,setStay,setLocked,setMagnetOn,setHide,updatePrefs,toggleFavorite,setSelected,update,remove,clone,removeWhere,undo,redo,cancel,
  down,move,up,dblclick,key,render,busy};
}
export type ChartDrawings=ReturnType<typeof useChartDrawings>;
