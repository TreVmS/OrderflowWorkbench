"use client";

import {useEffect,useMemo,useRef,useState} from "react";
import {useLocale} from "@/i18n/LocaleProvider";
import type {ChainRow,Expiry} from "@/lib/options/analytics";
import {chainSlice,priceLabel,interestSplit,type ContractSide} from "@/lib/options/chainSlice";
import {fmtQty} from "@/lib/orderflow/format";
import type {ContractViewCache} from "@/lib/options/contractView";
import {fmtAge,OPT} from "@/lib/options/format";
import {quoteAge,quoteTimeUtc} from "@/lib/options/quoteQuality";
import {ExpiryPicker} from "./OptionsBar";
import ContractsPanel from "./ContractsPanel";
import "./chain.css";

type Props = {
 rows:ChainRow[];underlying:string;expiries:Expiry[];expiry:string;onExpiry:(expiry:string)=>void;
 now:number;updated:number;freshnessSeconds:number;viewCache:ContractViewCache;
};
const qty=(n:number|null)=>n==null?"—":n.toLocaleString("en-US",{maximumFractionDigits:10});
const price=(n:number|null|undefined)=>n!=null && n>0 ? qty(n) : "—";
function Bar({oi,high,colour}:{oi:number|null;high:number;colour:string}){
 if (oi===null) return <i className="chain-gap" aria-hidden>·</i>;
 return <i aria-hidden style={{height:oi && high ? Math.max(.7,oi/high*100)+"%" : "2px",background:colour,opacity:oi ? 1 : .55}}/>;
}
export default function ChainPanel({rows,underlying,expiry,onExpiry,expiries,now,updated,freshnessSeconds,viewCache}:Props) {
 const ru=useLocale().locale==="ru";
 const l=(en:string,ruText:string)=>ru?ruText:en;
 const [side,setSide]=useState<ContractSide>("both");
 const [point,setPoint]=useState<{asset:string;expiry:string;strike:number}|null>(null);
 const [explore,setExplore]=useState(false);
 const scroll=useRef<HTMLDivElement>(null);
 const at=expiry==="all" ? expiries[0]?.label : expiry;
 const {columns,selected,forward,forwardTime,atm,max,known,fresh}=useMemo(()=>
   chainSlice(rows,at,side,now,freshnessSeconds),[rows,at,side,now,freshnessSeconds]);
 const current=columns.find(c=>point?.asset===underlying && point?.expiry===at && c.strike===point.strike)
   ?? columns.find(c=>c.strike===atm) ?? columns[0];
 const focus=current?.strike,split=current?interestSplit(current):null;
 const referenceAge=forwardTime===null?"unknown":quoteAge(forwardTime,now,freshnessSeconds);
 const step = Math.max(1,Math.ceil(columns.length/10));
 const high=max>0 ? max : 1;
 useEffect(()=>{
   const el=scroll.current;
   const chosen=el?.querySelector<HTMLElement>('[aria-pressed="true"]');
   if(el && chosen) el.scrollLeft=chosen.offsetLeft-(el.clientWidth-chosen.offsetWidth)/2;
 },[underlying,at,side,columns.length]);
 const display=(n:number|null)=>qty(n)+" "+underlying;
 return <div className="chain-view" data-options-task="chain" data-expiry={at}>
   <section className="chain-board">
     <header>
       <div>
         <h3>{l("Open interest by strike","Открытый интерес по страйкам")} · {underlying}</h3>
         <p>{quoteTimeUtc(updated)?.slice(11,19)??"—"} UTC · OI {known}/{selected.length}
           {" · "}{fresh}/{selected.length} &lt;{freshnessSeconds}s</p>
       </div>
       <ExpiryPicker value={at} expiries={expiries} onSelect={onExpiry}/>
       <div className="flex gap-1" role="group" aria-label={l("Contract side","Тип контракта")}>
         {(["both","call","put"] as const).map(k=><button key={k} type="button" className="op-button"
           aria-pressed={side===k} onClick={()=>setSide(k)}>
           {k==="both"?"Call + Put":k==="call"?"Call":"Put"}
         </button>)}
       </div>
     </header>
     <div className="chain-key">
       {side!=="put" && <span style={{color:OPT.callText}}>● Call</span>}
       {side!=="call" && <span style={{color:OPT.putText}}>● Put</span>}
       <span title={forwardTime?quoteTimeUtc(forwardTime)??undefined:undefined}>{l("Expiry forward","Форвард срока")} <b>{forward ? priceLabel(forward):"—"}</b> USD {referenceAge==="old"&&<small className="chain-age">{l("older quote","не свежая")}</small>}</span>
       <span>ATM <b>{atm ? priceLabel(atm):"—"}</b></span>
       <span className="ml-auto">{l("Strike · USD, listed order","Страйк · USD, по порядку")}</span>
     </div>
     {columns.length ? <div className="chain-plot">
       <div className="chain-axis" aria-hidden>{[1,.75,.5,.25,0].map(n=><span key={n}>{max || n===0 ? fmtQty(n*high) : "—"}</span>)}</div>
       <div className="chain-scroll" ref={scroll}>
         <div className="chain-bars" style={{minWidth:Math.max(columns.length*21,Math.min(columns.length,10)*62)}}>
           {columns.map((c,i)=>{
             const label=[l("Strike","Страйк")+" "+priceLabel(c.strike),
               ...(side!=="put"?["Call "+display(c.callOi)]:[]),...(side!=="call"?["Put "+display(c.putOi)]:[])].join(" · ");
             return <button type="button" key={c.strike} aria-label={label} title={label}
                 data-strike={c.strike} data-call={c.callOi??""} data-put={c.putOi??""}
                 aria-pressed={c.strike===focus} data-atm={c.strike===atm}
                 onClick={()=>setPoint({asset:underlying,expiry:at,strike:c.strike})}
                 onKeyDown={e=>{
                   if(e.key!=="ArrowLeft" && e.key!=="ArrowRight")return;
                   e.preventDefault();
                   const node=e.key==="ArrowLeft"? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling;
                   if(node instanceof HTMLButtonElement){node.focus();node.click();}
                 }}>
               {c.strike===atm && <em>ATM</em>}
               {side!=="put" && <Bar oi={c.callOi} high={high} colour={OPT.call}/>}
               {side!=="call" && <Bar oi={c.putOi} high={high} colour={OPT.put}/>}
               {i%step===0 && <span>{priceLabel(c.strike)}</span>}
             </button>;
           })}
         </div>
       </div>
     </div> : <p className="p-4">{l("No contracts for this expiry and side.","Для этого срока и типа контрактов нет.")}</p>}
     <p className="chain-caption">{l("Select a strike for quotes. OI sums contracts of the same side and strike in base units. A dot means missing OI. A short baseline means zero.","Выберите страйк. OI суммируется по стороне и страйку в базовом активе. Точка означает пропуск OI, короткая черта на оси — ноль.")}</p>
   </section>
   {current && <section className="chain-quotes" data-selected={focus}>
     <header>
       <h3>{at} · {priceLabel(focus)} USD {atm===focus && " · ATM"}</h3>
       <p>{l("Premium in","Премия в")} {underlying} · {l("Mark IV, % · Dash means no quote","Mark IV, % · Прочерк означает отсутствие котировки")}</p>
     </header>
     {split&&<div className="chain-pair" data-split={split.callShare??"unknown"}>
       {(["call","put"] as const).filter(key=>side==="both"||side===key).map(key=><div key={key} className={"chain-pair__"+key}>
          <span>{key==="call"?"Call":"Put"} OI</span>
          <strong>{split[key].total===null?"—":qty(split[key].total)} <small>{underlying}</small></strong>
          <small title={l("Contracts with reported open interest / listed contracts at this strike","Контракты с данными OI / число контрактов на страйке")}>OI {split[key].observed}/{split[key].listed}</small>
       </div>)}
       {side==="both"&&<div className="chain-pair__mix"><span>{l("Share of open interest at this strike","Доля OI на этом страйке")}</span>
          {split.callShare!==null?<><div className="chain-mix-bar" aria-hidden><i style={{width:split.callShare+"%"}}/></div>
          <small>Call {split.callShare.toFixed(1)}% · Put {(100-split.callShare).toFixed(1)}%</small></>:
          <small>{split.call.total===0&&split.put.total===0?l("Both sides reported zero OI. No split.","OI на обеих сторонах нулевой; доля не определяется."):l("Not calculated without both complete sides.","Нужны полные данные с обеих сторон.")}</small>}</div>}
     </div>}
     <div className="overflow-x-auto">
       <table><thead><tr>
         <th>{l("Contract","Контракт")}</th><th>OI · {underlying}</th><th>Mark IV</th><th>Bid</th><th>Mark</th><th>Ask</th><th>Δ</th><th>{l("Age","Возраст")}</th>
       </tr></thead><tbody>{[...current.call,...current.put].map(r=>{
         const age=quoteAge(r.ts,now,freshnessSeconds);
         return <tr key={r.sym}><th style={{color:r.kind===1?OPT.callText:OPT.putText}}>{r.sym}</th>
           <td>{qty(r.oi)}</td><td>{r.iv==null?"—":qty(r.iv)+"%"}</td><td>{price(r.bid)}</td>
           <td>{qty(r.mark)}</td><td>{price(r.ask)}</td><td>{qty(r.delta)}</td>
           <td className={age==="fresh"?"":"text-amber-300"} title={quoteTimeUtc(r.ts)??""}>{age==="fresh"||age==="old"?fmtAge(now-r.ts):"—"}</td></tr>;
       })}</tbody></table>
     </div>
   </section>}
   <button className="op-button self-start" type="button" onClick={()=>setExplore(!explore)} aria-expanded={explore}>
     {l("Search all active contracts","Поиск по всем действующим контрактам")} {explore?"−":"+"}
   </button>
   {explore && <div className="flex min-h-[520px] flex-col"><ContractsPanel rows={rows} underlying={underlying} now={now}
      freshnessSeconds={freshnessSeconds} viewCache={viewCache}/></div>}
 </div>;
}
