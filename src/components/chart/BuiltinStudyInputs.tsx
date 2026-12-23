"use client";
import {useId,useState} from "react";
import type {MetricInstance} from "@/lib/layout";
import {checkStudyParameters,resolveStudyParameters,type ParameterIssue} from "@/lib/chart/studies/parameters";
import {SettingsSegButton} from "./SettingsDrawerShell";

function issueText(issue:ParameterIssue,ru:boolean){
 if(issue.kind==="macd_order")return ru?"Быстрый период должен быть меньше медленного.":"The fast period must be shorter than the slow period.";
 const {name,min,max}=issue.field;
 return ru?`${name}: нужно целое число от ${min} до ${max}.`:`${name} must be a whole number from ${min} to ${max}.`;
}

type Props={instance:MetricInstance;ru:boolean;onSave:(updated:MetricInstance)=>void};
export default function BuiltinStudyInputs(props:Props){
 const saved=resolveStudyParameters(props.instance.metricId,props.instance.params);
 if(!saved.fields.length)return null;
 // Remount a draft only after the actual saved values or the chosen study change.
 const key=JSON.stringify([props.instance.id,props.instance.metricId,saved.fields.map(f=>String(saved.values[f.name]))]);
 return <InputDraft key={key} {...props} saved={saved}/>;
}

function InputDraft({instance,ru,onSave,saved}:{saved:ReturnType<typeof resolveStudyParameters>}&Props){
 const [draft,setDraft]=useState<Record<string,string>>({});
 const problemId=useId();
 const fields=saved.fields.map(f=>{
   const text=draft[f.name]??String(saved.values[f.name]);
   return {...f,text};
 });
 const values=Object.fromEntries(fields.map(f=>[f.name,f.text.trim()?Number(f.text):NaN]));
 const issue=checkStudyParameters(fields,values);
 const changed=fields.some(f=>values[f.name]!==saved.values[f.name]&&f.text!==String(saved.values[f.name]));
 function reset(){
   setDraft({});
   if(saved.fields.some(f=>saved.values[f.name]!==f.fallback))
     onSave({...instance,params:{...instance.params,...Object.fromEntries(saved.fields.map(f=>[f.name,f.fallback]))}});
 }
 return <form className="space-y-3" noValidate onSubmit={e=>{e.preventDefault();if(!issue&&changed)onSave({...instance,params:{...instance.params,...values}});}}>
   {saved.issue&&<p className="text-xs text-amber-300">{ru?"Сохранённые параметры недопустимы. Исправьте их или сбросьте на значения по умолчанию.":"Saved inputs are invalid. Correct them or reset to defaults."}</p>}
   {fields.map(f=>{
     const bad=issue?.kind==="range"?issue.field.name===f.name:issue?.kind==="macd_order"&&(f.name==="fast"||f.name==="slow");
     return <label key={f.name} className="flex flex-wrap items-center justify-between gap-2"><span>{f.name}</span>
       <input type="number" min={f.min} max={f.max} step={1} value={f.text}
         aria-invalid={bad||undefined} aria-describedby={bad?problemId:undefined} onChange={e=>{const value=e.currentTarget.value;setDraft(prev=>({...prev,[f.name]:value}));}}
         className="w-28 rounded border border-white/15 bg-slate-900 px-2 py-1 font-mono"/>
     </label>;
   })}
   {issue&&<p id={problemId} role="status" className="text-xs text-amber-300">{issueText(issue,ru)}</p>}
   <div className="flex flex-wrap gap-2">
     <button type="submit" disabled={!changed||!!issue}
       className="rounded border border-accent/30 px-2 py-1 font-mono text-ui-xs text-sky-200 disabled:opacity-40">
       {ru?"Применить параметры":"Apply inputs"}
     </button>
     <SettingsSegButton active={false} onClick={reset}>{ru?"Сбросить параметры":"Reset inputs"}</SettingsSegButton>
   </div>
 </form>;
}
