"use client";
import {useEffect,useMemo,useState,type ReactNode} from "react";
import type {NativeTool} from "@/lib/chart/nativeMath";
import {TOOLS} from "@/lib/chart/drawingTools";
import {TOOL_GUIDES} from "@/lib/chart/toolGuide";
import {indicatorGuide,pick,type IndicatorGuide} from "@/lib/chart/indicatorGuide";
import {customMetricDef,customOptionLabel,customParamLabel,mergeCustomParams} from "@/lib/customMetrics/schema";
import {DEMO_MAX_WINDOW} from "@/lib/chart/demoPaint";
import IndicatorDemo from "./IndicatorDemo";
import ToolDemo from "./ToolDemo";
import {GuideIcon} from "./icons";

export type IndicatorStyle={color?:string;levels?:number[];fill?:boolean;width?:number;dash?:number[];kind?:"line"|"histogram"};

function Section({title,children}:{title:string;children:ReactNode}){
 return <section className="space-y-1.5"><h3 className="font-mono text-ui-xs uppercase tracking-[0.14em] text-neon-pewter">{title}</h3>{children}</section>;
}

function Tags({guide,ru}:{guide:IndicatorGuide;ru:boolean}){
 if(!guide.tags?.length)return null;
 return <div className="mt-1.5 flex flex-wrap gap-1">{guide.tags.map(t=><span key={t.en} className="rounded-sm border border-neon-glow/25 bg-neon-glow/[0.08] px-1.5 py-px font-mono text-ui-xs text-[#8fbaff]">{pick(t,ru)}</span>)}</div>;
}

/**
 * Indicator card body: demo, what it shows, how to read it and the defaults. With `params` and
 * `onParamsChange` the demo slider edits the indicator on the chart; without them it edits the
 * demo only.
 */
export function IndicatorGuideBody({metricId,group,ru,params,onParamsChange,style,showHeader=false,title,eyebrow}:{metricId:string;group?:string|null;ru:boolean;params?:Record<string,number>|null;onParamsChange?:(p:Record<string,number>)=>void;style?:IndicatorStyle;showHeader?:boolean;title?:string;eyebrow?:string}){
 const guide=indicatorGuide(metricId,group),def=customMetricDef(metricId);
 const [local,setLocal]=useState<Record<string,number>|null>(null);
 useEffect(()=>setLocal(null),[metricId]);
 const merged=useMemo(()=>def?mergeCustomParams(def,local??params):{},[def,local,params]);
 const focus=def?.params.find(p=>p.key===guide.focus)??def?.params.find(p=>p.type==="int");
 const source=def?def.id:guide.proxy??"custom.log_return_x";
 const kind=style?.kind??guide.demoKind??(def?.kind==="histogram"&&(merged.output??0)===0?"histogram":"line");
 const set=(key:string,v:number)=>{if(!def)return;const next=mergeCustomParams(def,{...merged,[key]:v});if(onParamsChange)onParamsChange(next);else setLocal(next);};
 const levels=style?.levels??guide.levels??[];
 const name=title??def?.label??metricId;
 return <div className="space-y-3.5">
  {showHeader&&<header className="flex items-start gap-2.5">
   <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-neon-glow/30 bg-neon-glow/[0.08] text-[#8fbaff]"><GuideIcon guide={guide} size={18}/></span>
   <div className="min-w-0"><div className="text-ui-xs text-neon-pewter">{eyebrow??(ru?"Индикатор":"Indicator")}</div><h2 className="mt-0.5 truncate text-[14px] font-medium leading-tight text-whiteout">{name}</h2><Tags guide={guide} ru={ru}/></div>
  </header>}
  <IndicatorDemo source={source} scenario={guide.scenario} params={def?merged:null} color={style?.color??def?.color??"#8fbaff"} kind={kind} overlay={guide.overlay} levels={levels} bounds={guide.bounds} fill={style?.fill??true} width={style?.width??1.6} dash={style?.dash??[]} captions={guide.read.map(r=>pick(r,ru))} ru={ru}
   slider={focus?{label:customParamLabel(focus,ru?"ru":"en"),min:focus.min,max:Math.min(focus.max,Math.max(focus.default,DEMO_MAX_WINDOW)),step:focus.step,value:merged[focus.key]??focus.default,onChange:v=>set(focus.key,v)}:null}/>
  <Section title={ru?"Что показывает":"What it shows"}><p className="text-[12px] leading-relaxed text-gray-300">{pick(guide.what,ru)}</p></Section>
  <Section title={ru?"Как читать":"How to read"}><ul className="space-y-1">{guide.read.map(r=><li key={r.en} className="flex gap-2 text-[11.5px] leading-snug text-gray-300"><span aria-hidden="true" className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-neon-glow"/>{pick(r,ru)}</li>)}</ul></Section>
  <Section title={ru?"По умолчанию":"Defaults"}>
   <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded border border-graphite-light bg-graphite-deep px-2.5 py-2 font-mono text-ui-xs">
    {def?.params.map(p=><Row key={p.key} k={customParamLabel(p,ru?"ru":"en")} v={p.type==="choice"?customOptionLabel(p.options?.find(o=>o.value===p.default)??{value:p.default,label:String(p.default)},ru?"ru":"en"):p.key==="smooth"&&p.default===1?(ru?"нет":"off"):String(p.default)}/>)}
    <Row k={ru?"Где рисуется":"Drawn in"} v={guide.overlay||def?.pane==="overlay"?(ru?"на цене":"on price"):(ru?"отдельная панель":"own pane")}/>
    {guide.levels?.length?<Row k={ru?"Уровни":"Levels"} v={guide.levels.join(" · ")}/>:null}
    {guide.bounds?<Row k={ru?"Шкала":"Scale"} v={`${guide.bounds[0]}–${guide.bounds[1]}`}/>:null}
    {!def&&<Row k={ru?"Данные":"Data"} v={group==="model"?(ru?"модель Workbench":"Workbench model"):(ru?"конвейер Feed":"Feed pipeline")}/>}
   </dl>
   {!def&&<p className="text-ui-xs leading-snug text-gray-600">{ru?"Демо показывает типичную форму такой метрики на синтетическом рынке.":"The demo shows the typical shape of such a metric on a synthetic market."}</p>}
   {def&&focus&&focus.default>DEMO_MAX_WINDOW&&<p className="text-ui-xs leading-snug text-gray-600">{ru?`В демо окно сокращено до ${DEMO_MAX_WINDOW} баров.`:`The demo shortens the window to ${DEMO_MAX_WINDOW} bars.`}</p>}
  </Section>
 </div>;
}

function Row({k,v}:{k:string;v:string}){return <><dt className="text-gray-500">{k}</dt><dd className="text-right text-whiteout">{v}</dd></>;}

export function ToolGuideBody({tool,ru,showHeader=false}:{tool:NativeTool;ru:boolean;showHeader?:boolean}){
 const spec=TOOLS[tool],guide=TOOL_GUIDES[tool];
 const clicks=spec.points>0?String(spec.points):spec.points===-1?(ru?"зажать и вести":"hold and drag"):spec.points===-2?(ru?"сколько нужно":"as many as needed"):(ru?"не рисует":"does not draw");
 return <div className="space-y-3.5">
  {showHeader&&<header className="flex items-start gap-2.5">
   <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-neon-glow/30 bg-neon-glow/[0.08] text-[#8fbaff]"><svg width="18" height="18" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={spec.icon}/></svg></span>
   <div className="min-w-0"><div className="text-ui-xs text-neon-pewter">{ru?"Инструмент":"Tool"}</div><h2 className="mt-0.5 truncate text-[14px] font-medium leading-tight text-whiteout">{spec[ru?"ru":"en"]}</h2></div>
  </header>}
  <ToolDemo tool={tool} ru={ru}/>
  <Section title={ru?"Для чего":"What it is for"}><p className="text-[12px] leading-relaxed text-gray-300">{pick(guide.what,ru)}</p></Section>
  <Section title={ru?"Как поставить":"How to place"}><p className="text-[11.5px] leading-snug text-gray-300">{pick(guide.how,ru)}</p></Section>
  <Section title={ru?"Параметры":"Settings"}>
   <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded border border-graphite-light bg-graphite-deep px-2.5 py-2 font-mono text-ui-xs">
    <Row k={ru?"Точек":"Points"} v={clicks}/>
    {spec.hotkey&&<Row k={ru?"Клавиши":"Hotkey"} v={spec.hotkey}/>}
    {spec.points!==0&&<Row k={ru?"Цвет · толщина":"Colour · width"} v={ru?"голубой · 1.2px":"light blue · 1.2px"}/>}
    {spec.points!==0&&<Row k={ru?"После выбора":"Once selected"} v={ru?"цвет, толщина, замок, клон":"colour, width, lock, clone"}/>}
    {spec.volume&&<Row k={ru?"Данные":"Data"} v={ru?"объём свечей графика":"chart candle volume"}/>}
   </dl>
  </Section>
 </div>;
}
