import {PRINT_COLORS,type MapPrintKind,type PrintSummary} from "@/lib/liquidations/prints";
import {price,money,utc} from "./MapSources";
import css from "./Map.module.css";

export function ReportedMapSummary({kind,range,summary,ru,focusPrice}:{
 kind:MapPrintKind;range:string;summary:PrintSummary;ru:boolean;focusPrice:(price:number,time:number)=>void;
}){
 const cells=kind==="cells";
 const label=cells?(ru?"Сводка по ячейкам":"Aggregated liquidation cells"):(ru?"Ликвидации бирж":"Reported liquidations");
 return <section aria-label={label} data-map-report-kind={kind}>
   <h2>{label}<small>{range}</small></h2>
   <p>{cells?(ru?"Заполненные ячейки":"Nonempty cells"):(ru?"С привязкой к цене":"With price reference")} · {summary.count}
     {summary.count>0&&" · "+money(summary.total)}</p>
   {cells&&<p>{ru?"Это суммы внутри ценовых ячеек. Отметка стоит в центре ячейки, а не по цене исполнения. Число отдельных ликвидаций неизвестно.":
     "These are sums within price cells. Markers use cell midpoints, not execution prices. The number of individual liquidations is unknown."}</p>}
   {!!summary.count&&<>
     <div className={css.totals}>{(["long","short","unknown"] as const).map(s=>(summary.bySide[s]>0&&<span key={s}>{s}<strong>{money(summary.bySide[s])}</strong></span>))}</div>
     {!cells&&<p>{ru?"Сумма по цене из сообщения. Отметка может использовать последнюю известную цену маркировки или сделки.":
       "Size uses reported price. A marker can use a prior mark or trade price."}</p>}
     {summary.largest.map((p,i)=><button type="button" key={p.timestamp+"/"+i} className={css.row} onClick={()=>focusPrice(p.price,p.timestamp)}>
       <b style={{color:PRINT_COLORS[p.side]}}>{cells?(ru?"Ячейка":"Cell"):p.exchange} · {p.side}</b><b>{money(p.notional)}</b>
       <small>{utc(p.timestamp)} UTC</small><small title={cells?(ru?"Центр ценовой ячейки":"Price cell midpoint"):undefined}>
         {cells?"≈ ":""}{price(cells?p.price:p.reportedPrice??p.price)}
       </small>
     </button>)}
   </>}
 </section>;
}
