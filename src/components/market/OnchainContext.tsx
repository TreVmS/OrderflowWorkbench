"use client";
import {useState} from "react";
import {chainName,type OnchainOverview} from "@/lib/onchain";
import {contextNumber,reserveDetail,supplySnapshots,utcStamp,type SupplySeries} from "@/lib/onchain/context";
import css from "./Onchain.module.css";
const fmt=(n:number|null|undefined,compact=true)=>contextNumber(n)?n.toLocaleString("en-US",{notation:compact?"compact":"standard",maximumFractionDigits:compact?2:6}):"—";
function time(t:number|null|undefined){return <time title={utcStamp(t)}>{utcStamp(t).slice(0,10)}</time>;}
export function OnchainContext({data,ru}:{data:Pick<OnchainOverview,"sources"|"reserves"|"stablecoins"|"reserve_rules">;ru:boolean}){
 const [series,choose]=useState<SupplySeries>("all"),[asset,select]=useState("BTC");
 const source=(id:string)=>data.sources.find(s=>s.id===id);
 const reserves=source("defillama_cex"),stables=source("defillama_stablecoins");
 const snapshots=supplySnapshots(data.stablecoins,series),raw=data.reserves.find(r=>r.asset===asset)??data.reserves[0],venues=raw?reserveDetail(raw):[];
 const title=(v:SupplySeries)=>v==="all"?(ru?"Все USD-стейблкоины":"All USD-pegged"):v;
 return <div className={css.context}>
  <section>
   <h3>{ru?"Публичные резервы бирж":"Published exchange balances"}</h3>
   <p>DefiLlama CEX · {reserves?.status??"—"} · {ru?"опрос":"source read"} {utcStamp(reserves?.last_ok)}</p>
   <p>{ru?"Публично размеченные кошельки, в единицах актива. Указана дата самого свежего вклада, а не одновременного аудита всех бирж.":"Identified wallets, in asset units. The date is the newest contribution, not a simultaneous audit of every exchange."}</p>
   <div className={css.scroll}><table aria-label={ru?"Резервы по активам":"Balances by asset"}>
    <thead><tr><th>{ru?"Актив":"Asset"}</th><th>{ru?"Баланс":"Balance"}</th><th>{ru?"Сети":"Networks"}</th><th>{ru?"Последняя дата":"Latest UTC"}</th></tr></thead>
    <tbody>{data.reserves.map(r=><tr key={r.asset}>
     <td>{r.asset}</td><td title={fmt(r.balance,false)+" "+r.asset}>{fmt(r.balance)}</td>
     <td title={r.chains?.map(v=>chainName(v.chain)).join(", ")}>{r.chains?.length??"—"}</td>
     <td className={r.as_of&&Date.now()-r.as_of>86400000?css.warn:""}>{time(r.as_of)}</td>
    </tr>)}</tbody>
   </table></div>
   <details className={css.released}><summary>{ru?"Какие биржи раскрыты?":"Which exchanges are reported?"}</summary>
    {raw&&<><label>{ru?"Актив резервов":"Reserve asset"}<select value={raw.asset} onChange={e=>select(e.target.value)}>{data.reserves.map(r=><option key={r.asset}>{r.asset}</option>)}</select></label>
    <p>{ru?`${venues.length} раскрытых строк; в общем списке ${data.reserve_rules.exchanges.length} бирж. Feed раскрывает до 12 крупнейших. Сумма этих строк не заменяет общий баланс.`:`${venues.length} disclosed rows; ${data.reserve_rules.exchanges.length} exchanges in the configured universe. Feed lists up to the largest 12. These rows need not sum to the headline.`}</p>
    <div className={css.scroll}><table aria-label={(ru?"Раскрытые биржи ":"Disclosed exchanges ")+raw.asset}><thead><tr><th>{ru?"Биржа":"Exchange"}</th><th>{raw.asset}</th><th>UTC</th></tr></thead>
     <tbody>{venues.map(r=><tr key={r.exchange}><td>{r.exchange}</td><td title={fmt(r.balance,false)}>{fmt(r.balance)}</td><td>{utcStamp(r.asOf).slice(0,16)}</td></tr>)}</tbody></table></div></>}
    <p>{data.reserve_rules.exchanges.join(", ")}</p>
   </details>
  </section>
  <section data-supply={series}>
   <h3>{ru?"Стейблкоины в обращении":"Stablecoin supply"}</h3>
   <p>DefiLlama · {stables?.status??"—"} · {ru?"опрос":"source read"} {utcStamp(stables?.last_ok)}</p>
   <div className={css.stockPick} role="group" aria-label={ru?"Ряд стейблкоинов":"Stablecoin series"}>{(["all","USDT","USDC"] as const).map(s=>{
     const v=supplySnapshots(data.stablecoins,s)[0];return <button key={s} onClick={()=>choose(s)} aria-pressed={series===s}>
      <span>{title(s)}</span><b title={fmt(v.amount,false)+" "+v.unit}>{fmt(v.amount)} <small>{v.unit}</small></b></button>;
   })}</div>
   <p>{series==="all"?(ru?"Долларовая оценка отслеживаемых токенов с привязкой к USD, не сумма USDT и USDC.":"USD value of the tracked USD-pegged universe, not a sum of USDT and USDC."):
    (ru?"В единицах токена, без пересчёта по курсу доллара.":"Circulating token units, not converted at a dollar exchange rate.")}
    {ru?" Строка «Все сети» включает и другие сети.":" All chains includes networks outside the listed subset."}</p>
   <div className={css.scroll}><table aria-label={(ru?"Предложение по сетям, ":"Supply by network, ")+snapshots[0].unit}>
    <thead><tr><th>{ru?"Сеть":"Network"}</th><th>{snapshots[0].unit}</th><th title={ru?"Изменение к опубликованному значению на 7 дней раньше или до этого дня":"Change measured against the observation on or before seven days earlier"}>Δ 7d</th><th>UTC</th></tr></thead>
    <tbody>{snapshots.map(r=><tr key={r.chain} data-stable-chain={r.chain}>
     <td>{r.chain==="all"?(ru?"Все сети":"All chains"):chainName(r.chain)}</td>
     <td title={fmt(r.amount,false)+" "+r.unit}>{fmt(r.amount)}</td>
     <td title={fmt(r.change,false)+" "+r.unit}>{r.change!=null&&r.change>0?"+":""}{fmt(r.change)}</td>
     <td className={r.stale?css.warn:""}>{r.asOf??"—"}{r.stale&&<small> · {ru?"устарело":"stale"}</small>}</td>
    </tr>)}</tbody>
   </table></div>
  </section>
 </div>;
}
