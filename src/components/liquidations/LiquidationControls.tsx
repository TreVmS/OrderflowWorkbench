"use client";
import {useRef,useState} from "react";
import FloatingPanel from "@/components/ui/FloatingPanel";
import { useLocale } from "@/i18n/LocaleProvider";
import type { LiquidationMap, MapMode } from "@/lib/liquidations/map";
export default function LiquidationControls({enabled,onEnabled,mode,onMode,opacity,onOpacity,map,status,error,symbol}:{enabled:boolean;onEnabled:(v:boolean)=>void;mode:MapMode;onMode:(v:MapMode)=>void;opacity:number;onOpacity:(v:number)=>void;map:LiquidationMap|null;status:string;error:string|null;symbol:string|null}){
  const ru=useLocale().locale==="ru";
  const anchor=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);
  const name=ru?"Зоны ликвидаций":"Liquidation zones";
  const modes:Record<MapMode,string>={
    estimated:ru?"Оценка":"Estimate", long:ru?"Оценка · лонг":"Estimate · long",
    short:ru?"Оценка · шорт":"Estimate · short",real:ru?"Факт":"Prints",
    both:ru?"Оценка + факт":"Estimate + prints",
  };
  const info=ru?"Оценка показывает модельные зоны риска. Точки отмечают зарегистрированные биржей ликвидации.":"Estimates show modelled exposure. Dots mark liquidations reported by exchanges.";
  return <div className={"inline-flex shrink-0 items-stretch whitespace-nowrap rounded-md border text-ui-xs "+(enabled?"border-sky-400/40 bg-sky-400/10 text-sky-100":"border-white/15 text-neon-ash")}>
    <button type="button" aria-pressed={enabled} onClick={()=>onEnabled(!enabled)} title={info} className="rounded-l-md px-2 py-1 hover:bg-white/5">
      <span aria-hidden className={"mr-1.5 inline-block size-1.5 rounded-full "+(enabled?"bg-sky-300":"bg-white/30")}/>{name}
    </button>
    <button type="button" ref={anchor} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(!open)} title={info}
      className="rounded-r-md border-l border-white/10 px-2 py-1 hover:bg-white/5">
      {modes[mode]}{enabled&&(error?" ⚠":!map?" …":"")} <span aria-hidden>⌄</span>
    </button>
    {open&&<FloatingPanel anchor={anchor} onClose={()=>setOpen(false)} label={name}>
      <div className="space-y-2 px-3 text-xs text-neon-ash">
        <p className="font-medium text-white">{name}</p>
        <div className="space-y-0.5">{(Object.keys(modes) as MapMode[]).map(id=><button key={id} type="button" aria-pressed={mode===id}
          onClick={()=>onMode(id)} className="flex w-full justify-between rounded px-2 py-1.5 hover:bg-white/5 aria-pressed:bg-blue-400/10 aria-pressed:text-sky-200">
          {modes[id]}{mode===id&&<span aria-hidden>✓</span>}
        </button>)}</div>
        <p className="text-[11px] leading-relaxed text-slate-400">{info}</p>
        <label className="flex items-center gap-2">{ru?"Яркость":"Opacity"}
          <input type="range" min="0.15" max="0.85" step="0.05" value={opacity} onChange={e=>onOpacity(Number(e.target.value))} className="min-w-0 flex-1 accent-sky-400"/>
          {Math.round(opacity*100)}%
        </label>
        {enabled&&<p role="status" className={error?"text-amber-200":""}>{error??(map?status:ru?"Загрузка…":"Loading…")}</p>}
        <a href={"/liquidation-map"+(symbol?"?symbol="+encodeURIComponent(symbol):"")} className="block border-t border-white/10 pt-2 text-sky-300">{ru?"Открыть полную карту":"Open full map"} ↗</a>
      </div>
    </FloatingPanel>}
  </div>;
}
