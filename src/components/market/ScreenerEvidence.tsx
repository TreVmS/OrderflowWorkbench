"use client";
import {useEffect,useId,useRef} from "react";
import type {MarketDerivs,HistorySeries,MarketRow,PriceMeasure} from "@/lib/marketBoard";
import {fmtPrice} from "@/lib/formatUsd";
import {signed} from "./marketUi";

function utcStamp(value:number|undefined){
 const d=new Date(value??NaN);
 return Number.isFinite(d.getTime())?d.toISOString().slice(0,16).replace("T"," ")+" UTC":null;
}

export function overviewPriceEvidence(row:MarketRow,ru:boolean){
 if(row.price==null||!Number.isFinite(row.price))return ru?"Цена в сводке не получена":"Overview price unavailable";
 const ts=row.priceFrame==="5m"&&row.ts&&/(?:Z|UTC|GMT|[+-]\d{2}:?\d{2})$/i.test(row.ts.trim())?utcStamp(Date.parse(row.ts)):null;
 return ts?(ru?`Сводка Feed · начало 5м свечи ${ts} · площадка не указана`:`Feed overview · 5m bucket opened ${ts} · venue not identified`):
  (ru?"Сводка Feed · время свечи и площадка не подтверждены":"Feed overview · candle time and venue not confirmed");
}

export function historyEvidence(d:MarketDerivs|undefined,series:HistorySeries,value:number|null|undefined,ru:boolean,measure?:PriceMeasure){
 if(!d)return ru?"История контракта ещё не проверена":"Contract history pending · not checked yet";
 if(value!=null&&Number.isFinite(value)){
  if(!measure)return utcStamp(d.sampledAt)??undefined;
  const p=d.priceEvidence?.[measure],at=utcStamp(p?.at),ref=utcStamp(p?.referenceAt);
  if(!p||!at||!ref)return ru?"Время цены для расчёта не указано":"Price observation time not reported";
  const close=ru?`Закрытие Gold ${p.frame} · ${at}`:`Gold ${p.frame} close · ${at}`;
  return close+(measure==="rangePos"?(ru?` · диапазон 24ч до ${ref}`:` · against the 24h range ending ${ref}`):
   (ru?` · относительно закрытия ${ref}`:` · versus close at ${ref}`));
 }
 const issue=d.issues?.[series]??(d.sampledAt&&d.issues?"insufficient":null);
 if(measure&&issue==="insufficient"&&d.priceEvidence){
  if(measure==="rangePos")return ru?"Нужны закрытие Gold и ненулевой диапазон из 24 закрытых часовых свечей":"Needs a Gold close and a nonzero range from 24 completed hourly bars";
  return measure==="chg1h"?(ru?"Нет пары свежих закрытий Gold 5м с разницей ровно час":"No recent pair of Gold 5m closes exactly one hour apart"):
   (ru?"Нет пары закрытий Gold 1ч с разницей ровно четыре часа":"No pair of Gold 1h closes exactly four hours apart");
 }
 if(!issue)return ru?"Источник не указал причину пропуска":"Source did not report why this value is missing";
 return {
  unavailable:ru?"Источник временно недоступен":"Source temporarily unavailable",
  access:ru?"Ряд недоступен с текущим доступом к данным":"Series unavailable with current data access",
  unsupported:ru?"Ряд не поддерживается":"Series unsupported",
  mismatch:ru?"Не совпадает контракт или интервал":"Contract or interval mismatch",
  insufficient:ru?"Недостаточно сопоставимых наблюдений":"Insufficient matching history"
 }[issue];
}
type Props={row:MarketRow;d?:MarketDerivs;ru:boolean;close:()=>void};
export function ScreenerEvidence({row,d,ru,close}:Props){
 const ref=useRef<HTMLDialogElement>(null),title=useId(),local=(en:string,ruText:string)=>ru?ruText:en;
 useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>{dialog?.close();};},[]);
 const rows:Array<[string,HistorySeries,number|null|undefined,(v:number)=>string,PriceMeasure?]>=[
  ["1h","ohlcv5m",d?.chg1h,v=>signed(v),"chg1h"],["4h","ohlcv",d?.chg4h,v=>signed(v),"chg4h"],
  [local("Position in 24h range","Положение в диапазоне 24ч"),"ohlcv",d?.rangePos,v=>(100*v).toFixed(0)+"%","rangePos"],
  [local("OI change · 24h","Изменение OI · 24ч"),"oi",d?.oiChg24,v=>signed(v,1)],
  [local("Mark–index basis","Базис mark–index"),"basis",d?.basisBps,v=>v.toFixed(1)+" bp"],
  [local("Taker imbalance · 24h","Дисбаланс сделок · 24ч"),"cvd",d?.cvdImb24,v=>signed(v,1)],
  [local("Annualized volatility · 24h","Волатильность 24ч · годовая"),"ohlcv",d?.rv24,v=>v.toFixed(1)+"%"],
  [local("Consecutive hourly closes","Последовательные часовые закрытия"),"ohlcv",d&&d.spark.length>=2?d.spark.length:null,v=>String(v)],
 ];
 return <dialog ref={ref} aria-labelledby={title} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}}}
 className="fixed inset-0 m-auto max-h-[85dvh] w-[31rem] max-w-[calc(100vw-24px)] overflow-y-auto rounded-lg border border-white/15 bg-[#0c1018] p-4 text-ui-sm text-cloud shadow-2xl backdrop:bg-black/55">
   <div className="flex items-start justify-between gap-3"><h2 id={title} className="font-semibold text-whiteout"><span className="block text-ui-xs text-neon-ash">{local("History behind this row","История этой строки")}</span>{row.symbol}</h2>
   <button type="button" className="rounded border border-white/15 px-2 py-1 hover:border-blue-300" onClick={close} autoFocus>{local("Close","Закрыть")}</button></div>
   <p className="mt-2 text-neon-ash">{local("Gold combines venues for this exact contract and quote currency. The separate overview price can instead come from Feed's preferred venue.","Gold объединяет площадки для этого контракта и валюты котировки. Отдельная цена в сводке может быть с предпочтительной площадки Feed.")}</p>
   <dl className="mt-3 divide-y divide-white/10">
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-2 py-1.5">
      <dt>{local("Overview price","Цена в сводке")}</dt><dd className="text-right"><span className="font-mono tabular-nums text-whiteout">{fmtPrice(row.price)}</span>
      <span className="block text-ui-xs text-neon-pewter">{overviewPriceEvidence(row,ru)}</span></dd>
    </div>
   {rows.map(([label,series,v,fmt,measure])=>{
    const known=v!=null&&Number.isFinite(v);
    return <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-2 py-1.5">
     <dt>{label}</dt><dd className="text-right">{known&&<span className="font-mono tabular-nums text-whiteout">{fmt(v)}</span>}
     {(!known||measure)&&<span className="block text-ui-xs text-neon-pewter">{historyEvidence(d,series,v,ru,measure)}</span>}</dd>
    </div>;
   })}</dl>
 </dialog>;
}
