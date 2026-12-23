"use client";

import {useId,useState} from "react";
import type {MetricInstance} from "@/lib/layout";
import {type CustomMetricDef,customParamLabel,defaultCustomParams,mergeCustomParams} from "@/lib/customMetrics/schema";
import {varianceRatioWindowFits} from "@/lib/quant/estimators";
import {SettingsSegButton} from "./SettingsDrawerShell";

type Props={instance:MetricInstance;definition:CustomMetricDef;ru:boolean;onSave:(updated:MetricInstance)=>void};

export default function VarianceRatioInputs(props:Props){
 const {instance,definition}=props, saved=mergeCustomParams(definition,instance.params);
 return <Draft key={JSON.stringify([instance.id,instance.metricId,saved])} saved={saved} {...props}/>;
}

function Draft({instance,definition,ru,onSave,saved}:Props&{saved:Record<string,number>}){
 const [draft,setDraft]=useState<Record<string,string>>({});
 const issueId=useId();
 const fields=definition.params.map(p=>({...p,text:draft[p.key]??String(saved[p.key])}));
 const values=Object.fromEntries(fields.map(p=>[p.key,p.text.trim()?Number(p.text):NaN]));
 const changed=fields.filter(p=>values[p.key]!==saved[p.key]);
 const outOfRange=fields.find(p=>{const v=values[p.key];return !Number.isInteger(v)||v<p.min||v>p.max||(v-p.min)%p.step!==0;});
 const valid=varianceRatioWindowFits(values.window,values.q);
 const savedInvalid=!varianceRatioWindowFits(saved.window,saved.q);
 const defaults=defaultCustomParams(definition);
 const problem=outOfRange?(ru?`${customParamLabel(outOfRange,"ru")}: ${outOfRange.min}–${outOfRange.max}, шаг ${outOfRange.step}.`:
   `${customParamLabel(outOfRange)}: ${outOfRange.min}–${outOfRange.max}, in steps of ${outOfRange.step}.`):!valid?(ru?
   "q должно быть меньше окна: нужны хотя бы две q-барные доходности внутри него.":
   "q must be shorter than the window: at least two q-bar returns must fit inside it."):null;
 return <form className="space-y-3" noValidate onSubmit={e=>{
   e.preventDefault();
   if(!problem&&changed.length)onSave({...instance,params:{...instance.params,...Object.fromEntries(changed.map(p=>[p.key,values[p.key]]))}});
 }}>
   {savedInvalid&&<p className="text-xs text-amber-300">{ru?"Сохранённые параметры недопустимы. Исправьте их или сбросьте на значения по умолчанию.":"Saved inputs are invalid. Correct them or reset to defaults."}</p>}
   {fields.map(p=>{
     const bad=outOfRange?outOfRange.key===p.key:!valid&&(p.key==="window"||p.key==="q");
     return <label key={p.key} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{customParamLabel(p,ru?"ru":"en")}</span>
       <input type="number" min={p.min} max={p.max} step={p.step} value={p.text}
         aria-invalid={bad||undefined} aria-describedby={bad?issueId:undefined} onChange={e=>{const next=e.currentTarget.value;setDraft(prev=>({...prev,[p.key]:next}));}}
         className="w-28 rounded border border-white/15 bg-slate-900 px-2 py-1 font-mono"/>
     </label>;
   })}
   {problem&&<p id={issueId} role="status" className="text-xs text-amber-300">{problem}</p>}
   <div className="flex flex-wrap gap-2">
     <button type="submit" disabled={!changed.length||!!problem}
       className="rounded border border-accent/30 px-2 py-1 font-mono text-ui-xs text-sky-200 disabled:opacity-40">
       {ru?"Применить параметры":"Apply inputs"}
     </button>
     <SettingsSegButton active={false} onClick={()=>{setDraft({});if(fields.some(p=>saved[p.key]!==defaults[p.key]))onSave({...instance,params:{...instance.params,...defaults}});}}>
       {ru?"Сбросить параметры":"Reset inputs"}
     </SettingsSegButton>
   </div>
 </form>;
}
