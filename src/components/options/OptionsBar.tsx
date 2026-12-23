"use client";
import {type ReactNode} from "react";
import {useLocale} from "@/i18n/LocaleProvider";
import "./optionsBar.css";


type Props = {
  asset:string; assets:string[]; onSelect:(asset:string)=>void;
  navigation?:ReactNode; filters?:ReactNode; actions?:ReactNode;
};
export default function OptionsBar({asset,assets,onSelect,navigation,filters,actions}:Props) {
  const ru = useLocale().locale === "ru";
  const name = ru ? "Базовый актив" : "Underlying";
  return <div className="option-bar">
    <div className="option-bar-top">
      <div role="group" aria-label={name} className="option-assets">
        <span>{name}</span>
        {assets.map(a=><button key={a} type="button" aria-pressed={a===asset} onClick={()=>onSelect(a)}>{a}</button>)}
      </div>
      {actions && <div className="option-actions">{actions}</div>}
    </div>
    {(navigation || filters) && <div className="option-bar-tools">
      {navigation && <div className="option-navigation" role="group" aria-label={ru?"Раздел":"View"}>{navigation}</div>}
      {filters && <div className="option-filters">{filters}</div>}
    </div>}
  </div>;
}

export function ExpiryPicker({value,expiries,onSelect,aggregate=false}:{
  value:string; expiries:readonly {label:string;ts:number}[];onSelect:(expiry:string)=>void;aggregate?:boolean;
}){
  const ru = useLocale().locale === "ru";
  return <label className="op-expiry">{ru?"Срок":"Expiry"}
    <select value={value} onChange={e=>onSelect(e.target.value)} aria-label={ru?"Экспирация":"Expiry"}>
      {aggregate && <option value="all">{ru?"Все выбранные":"All selected"}</option>}
      {expiries.map(e=><option key={e.ts} value={e.label}>{e.label} · {new Date(e.ts).toISOString().slice(11,16)} UTC</option>)}
    </select>
  </label>;
}

export function OptionSkeleton({label}:{label:string}) {
  return <section className="option-skeleton" role="status" aria-busy="true">
    <span>{label}</span><div/><div/><div/><div/>
  </section>;
}
