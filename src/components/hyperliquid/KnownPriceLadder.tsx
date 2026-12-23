"use client";
import {useMemo} from "react";
import {positionLadder,type LadderRow} from "@/lib/hyperliquid/ladder";
import {px,usdCompact,type HlPositioning} from "@/lib/hyperliquid/types";
import css from "./Whales.module.css";
const exact=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:8});
export function KnownPriceLadder({read,coin,now,ru}:{read?:HlPositioning;coin:string;now:number;ru:boolean}){
 const t=(en:string,ruText:string)=>ru?ruText:en;
 const {state,rows,max,mark,positions}=useMemo(()=>positionLadder(read,coin,now),[read,coin,now]);
 if(state!=="ready")return <p data-hl-ladder={state} className={css.ladderNote}>{state==="stale"?t("The last position snapshot is stale.","Последний снимок позиций устарел."):state==="invalid"?t("Source buckets could not be reconciled; no amounts shown.","Корзины из источника не согласуются; суммы не показаны."):
   t("No current mark and price-bucket snapshot for this asset.","Нет текущего снимка с ценой mark и корзинами для актива.")}</p>;
 const row=(r:LadderRow)=><div key={r.price} data-hl-bucket={r.price} className={css.ladderRow}>
  <div><b title={exact(r.price)}>{px(r.price)}</b><small>{(r.distance>0?"+":"")+(r.distance*100).toLocaleString(ru?"ru":"en",{maximumFractionDigits:2})}%</small></div>
  <div className={css.ladderAmounts}><span title={`${exact(r.long)} USD`} data-side="long">{usdCompact(r.long)}</span><span title={`${exact(r.short)} USD`} data-side="short">{usdCompact(r.short)}</span>
   <div className={css.ladderTrack} aria-hidden="true"><i style={{width:100*r.long/max+"%"}}/><i style={{width:100*r.short/max+"%"}}/></div>
  </div><span className={css.ladderN}>{r.n}</span>
 </div>;
 return <div data-hl-ladder="ready" className={css.ladder}>
  <p>{t("Observed positions in these buckets","Позиции в этих корзинах")}: <b>{positions}</b> · {t("not market-wide","не весь рынок")}</p>
  {rows.length?<><div className={css.ladderHead}><span>{t("Bucket / Δ mark","Корзина / Δ mark")}</span><div><span>{t("Long · USD","Лонг · USD")}</span><span>{t("Short · USD","Шорт · USD")}</span></div><abbr title={t("Positions","Позиции")}>N</abbr></div>
  <div className={css.ladderScroll} tabIndex={0} role="region" aria-label={t("Known liquidation price buckets","Корзины известных цен ликвидации")}>
   {rows.filter(r=>r.distance>1e-10).map(row)}
   <div className={css.ladderMark}>Mark · {px(mark)}</div>
   {rows.filter(r=>r.distance<=1e-10).map(row)}
  </div></>:<p>{t("No reported price buckets in the ±25% band. Positions without a published liquidation price are unknown, not zero exposure.","В полосе ±25% нет зарегистрированных корзин. Для позиций без цены ликвидации риск неизвестен, а не равен нулю.")}</p>}
  {!!rows.length&&<p>{t("Rounded bucket centres. Bars show each side’s current position notional, on one common scale. This is not a forecast of the liquidation amount.","Показаны округлённые центры корзин. Полосы сравнивают текущий номинал сторон на единой шкале. Это не прогноз суммы ликвидаций.")}</p>}
 </div>;
}
