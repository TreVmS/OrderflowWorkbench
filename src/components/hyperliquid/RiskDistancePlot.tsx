"use client";
import {useId,useState} from "react";
import {RISK_BANDS,type RiskBand} from "@/lib/hyperliquid/coverage";
import {usdCompact} from "@/lib/hyperliquid/types";
import css from "./Whales.module.css";

/** Four disjoint categories. Bar length is a share of the known sample in
 * THIS side, never a share of venue OI or a liquidation probability. */
export function RiskDistancePlot({side,bands,partial,ru}:{side:"long"|"short";bands:RiskBand[];partial:boolean;ru:boolean}){
 const [mode,pick]=useState<"usd"|"count">("usd"),caption=useId();
 const total=bands.reduce((n,b)=>n+b[mode],0);
 if(!Number.isFinite(total)||total<=0)return null;
 const text=(en:string,other:string)=>ru?other:en;
 return <figure className={css.distancePlot} data-side={side} aria-labelledby={caption}>
  <figcaption id={caption}>
   <span>{text("Distance from mark", "Расстояние от mark")}</span>
   <span role="group" aria-label={text("Distribution by","Распределение по")}>
    {(["usd","count"] as const).map(m=><button key={m} type="button" aria-pressed={mode===m}
      onClick={()=>pick(m)}>{m==="usd"?"USD":text("Positions","Позиции")}</button>)}
   </span>
  </figcaption>
  <ol aria-label={text("Liquidation distance of priced "+(side==="long"?"longs":"shorts"),"Расстояние до ликвидации известных "+(side==="long"?"лонгов":"шортов"))}>
   {bands.map((b,i)=>{
    const pct=b[mode]/total*100, label=RISK_BANDS[i].label;
    const amount=partial&&!b.count?text("None observed","Не наблюд."):usdCompact(b.usd);
    const desc=label+": "+amount+" · "+text("positions","позиций")+": "+b.count+" · "+pct.toFixed(1)+"%";
    return <li key={b.id} data-band={b.id} data-count={b.count} data-notional={b.usd} title={desc}>
     <span>{label}</span><span className={css.distanceBar} aria-hidden="true"><i style={{width:pct+"%"}}/></span>
     <b>{mode==="usd"?amount:b.count}</b>
    </li>;
   })}
  </ol>
  <small>{mode==="usd"?text("Share of priced notional, USD.", "Доля учтённого номинала, USD."):text("Share of priced positions, by count.", "Доля учтённых позиций, по количеству.")}</small>
 </figure>;
}
