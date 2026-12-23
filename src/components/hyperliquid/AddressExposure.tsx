import {useState} from "react";
import {signedUsd} from "@/lib/hyperliquid/types";
import type {visibleBalance} from "@/lib/hyperliquid/coverage";
import css from "./Whales.module.css";
/** Cross-sectional positions, not an account PnL series or wealth estimate. */
export function AddressExposure({view,ru}:{view:ReturnType<typeof visibleBalance>;ru:boolean}){
 const [all,expand]=useState(false),priced=view.rows.filter(r=>r.usd!==null),max=priced.reduce((m,r)=>Math.max(m,Math.abs(r.usd!)),0);
 if(!Number.isFinite(max)||max<=0)return null;
 const rows=all?priced:priced.slice(0,6);return <figure className={css.addressExposure} aria-label={ru?"Номинал по активам":"Notional by asset"}>
  <figcaption>{ru?"Номинал по активам · USD":"Notional by asset · USD"}<small>{ru?"шорт ← 0 → лонг":"short ← 0 → long"}</small></figcaption>
  <div>{rows.map(r=>{const val=r.usd!,pct=50*Math.abs(val)/max;return <div key={r.coin} className={css.addressExposureRow} data-exposure-asset={r.coin}>
   <b>{r.coin}</b><span className={css.addressAxis} aria-hidden="true"><i data-side={val>=0?"long":"short"} style={{width:pct+"%",left:(val>=0?50:50-pct)+"%"}}/></span>
   <span title={val.toLocaleString("en-US",{maximumFractionDigits:8})+" USD"}>{signedUsd(val)}</span>
  </div>;})}</div>
  {priced.length>6&&<button type="button" aria-expanded={all} onClick={()=>expand(!all)}>{all?(ru?"Свернуть":"Show fewer"):(ru?`Все ${priced.length}`:`Show all ${priced.length}`)}</button>}
 </figure>;
}
