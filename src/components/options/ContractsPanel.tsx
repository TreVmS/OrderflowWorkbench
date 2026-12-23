"use client";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import type {ChainRow} from "@/lib/options/analytics";
import {contractPage,PAGE_SIZES,ContractViewCache, type ContractView} from "@/lib/options/contractView";
import {contractCsv} from "@/lib/options/contractCsv";
import {finite, matchesOi, sortedOi, positive, nonnegative} from "@/lib/options/observations";
import {compareIvWidths,observedIvWidth,quoteAge,quoteTimeUtc,quoteWindow} from "@/lib/options/quoteQuality";
import {Panel} from "@/components/ui/AnalysisPanel";
import {fmtAge} from "@/lib/options/format";
import {useLocale} from "@/i18n/LocaleProvider";

type Props={rows:ChainRow[];underlying:string;now:number;freshnessSeconds?:number;viewCache:ContractViewCache};
type Field="sym"|"iv"|"delta"|"oi"|"mark"|"age"|"exp"|"strike"|"kind"|"bidIv"|"askIv"|"bid"|"ask";
const CORE:Field[]=["sym","iv","delta","oi","mark","age"];
const ALL:Field[]=["sym","iv","delta","oi","mark","age","exp","strike","kind","bidIv","askIv","bid","ask"];
const LABEL:Record<Field,[string,string]>={sym:["Contract","Контракт"],iv:["IV %","IV %"],delta:["Δ","Δ"],oi:["OI / base","OI / база"],mark:["Mark / base","Mark / база"],age:["Quote age","Возраст"],exp:["Expiry","Экспирация"],strike:["Strike","Страйк"],kind:["C/P","C/P"],bidIv:["Bid IV %","Bid IV %"],askIv:["Ask IV %","Ask IV %"],bid:["Bid / base","Bid / база"],ask:["Ask / base","Ask / база"]};
const control="h-8 rounded border border-graphite-light bg-blackout px-2 text-cloud focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent";
const num=(v:unknown,d=3)=>finite(v)?v.toLocaleString("en-US",{maximumFractionDigits:d}):"—";
const safeMin=(v:string)=>Math.max(0,Number(v)||0);

function downloadCsv(rows:ChainRow[],underlying:string){
 const url=URL.createObjectURL(new Blob([contractCsv(rows)],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=underlying+"-option-contracts.csv";a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function ContractsPanel({rows,underlying,now,freshnessSeconds=60,viewCache}:Props){
 const ru=useLocale().locale==="ru",t=(en:string,russian:string)=>ru?russian:en;
 const [initial]=useState(()=>viewCache.get(underlying)),view=useRef<ContractView>({...initial});
 const outer=useRef<HTMLDivElement>(null),grid=useRef<HTMLDivElement>(null),restored=useRef(false);
 const [q,setQ]=useState(initial.q),[kind,setKind]=useState(initial.kind),[oi,setOi]=useState(initial.oi),[spread,setSpread]=useState(initial.spread);
 const [sort,setSort]=useState(initial.sort),[fresh,setFresh]=useState(initial.fresh),[allFields,setAllFields]=useState(initial.allFields);
 const [pageIndex,setPageIndex]=useState(initial.pageIndex),[pageSize,setPageSize]=useState(initial.pageSize);
 const [selected,setSelected]=useState(initial.selected),[details,setDetails]=useState(initial.details);
 useEffect(()=>{Object.assign(view.current,{q,kind,oi,spread,sort,fresh,allFields,selected,details,pageIndex,pageSize});viewCache.set(underlying,view.current);},[q,kind,oi,spread,sort,fresh,allFields,selected,details,pageIndex,pageSize,underlying,viewCache]);
 const captureGrid=()=>{
  const el=grid.current;if(!el||!restored.current)return;
  const body=el.querySelector("tbody"),rowH=body?.rows[0]?.offsetHeight??0,top=el.scrollTop;
  view.current.gridTop=top;view.current.gridLeft=el.scrollLeft;const idx=rowH?Math.max(0,Math.floor(top/rowH)):0;
  view.current.anchor=body?.rows[idx]?.dataset.symbol??"";view.current.anchorOffset=rowH?top-idx*rowH:0;
  viewCache.set(underlying,view.current);
 };
 useLayoutEffect(()=>{
  if(!grid.current||rows.length===0||restored.current)return;
  const el=grid.current,b=el.querySelector("tbody");
  const anchor=initial.anchor&&b?Array.from(b.rows).findIndex(r=>r.dataset.symbol===initial.anchor):-1;
  const first=b?.rows[0]?.offsetHeight??0;
  el.scrollTop=anchor>=0&&first?anchor*first+initial.anchorOffset:initial.gridTop;
  el.scrollLeft=initial.gridLeft;if(outer.current)outer.current.scrollTop=initial.outerTop;
  restored.current=true;
 },[initial,rows.length]);
 const seconds=quoteWindow(freshnessSeconds),sortClock=fresh?now:0,fields=allFields?ALL:CORE;
 const filtered=useMemo(()=>{
  const text=q.trim().toLowerCase(),min=safeMin(oi),max=spread.trim()===""?null:safeMin(spread);
  return rows.filter(r=>(!text||r.sym.toLowerCase().includes(text))&&(kind==="all"||r.kind===(kind==="call"?1:-1))&&matchesOi(r.oi,min)&&
    (!fresh||(r.expTs>sortClock&&quoteAge(r.ts,sortClock,seconds)==="fresh"))&&(max===null||(observedIvWidth(r.bidIv,r.askIv)??Infinity)<=max))
   .sort((a,b)=>(sort==="oi"?sortedOi(a.oi,b.oi):sort==="spread"?compareIvWidths(observedIvWidth(a.bidIv,a.askIv),observedIvWidth(b.bidIv,b.askIv)):0)||a.expTs-b.expTs||a.strike-b.strike||b.kind-a.kind);
 },[rows,q,kind,oi,spread,sort,fresh,sortClock,seconds]);
 const page=contractPage(filtered.length,pageIndex,pageSize),visible=filtered.slice(page.start,page.end);
 const chosen=visible.find(r=>r.sym===selected)??visible[0];
 const goto=(index:number)=>{setPageIndex(index);if(grid.current)grid.current.scrollTop=0;};
 const filterChanged=()=>{setPageIndex(0);if(grid.current)grid.current.scrollTop=0;};

 const reset=()=>{filterChanged();setQ("");setKind("all");setOi("");setSpread("");setFresh(false);setSort("expiry");};
 const select=(s:string)=>{setSelected(s);setDetails(true);};
 const cell=(r:ChainRow,f:Field)=>{
  switch(f){
   case "sym":return <button type="button" title={r.sym} aria-pressed={chosen?.sym===r.sym} onClick={()=>select(r.sym)} className="rounded text-left hover:text-accent focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent">{r.sym}</button>;
   case "kind":return r.kind===1?"CALL":"PUT";case "exp":return r.exp;
   case "age":return quoteAge(r.ts,now,seconds)==="future"?t("future","из будущего"):quoteTimeUtc(r.ts)?fmtAge(now-r.ts):"—";
   case "iv":case "bidIv":case "askIv":return num(r[f],2);
   case "delta":return num(r.delta,3);case "oi":return num(r.oi,2);case "strike":return num(r.strike,12);
   default:return num(r[f],7);
  }
 };
 const filterApplied=!!(q||kind!=="all"||oi||spread||fresh||sort!=="expiry");
 return <div ref={outer} onScroll={e=>{if(e.target===outer.current&&restored.current){view.current.outerTop=e.currentTarget.scrollTop;viewCache.set(underlying,view.current);}}} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2" data-options-task="contract-discovery">
  <Panel className="shrink-0 overflow-hidden" title={t("Contracts","Контракты")}
    sub={t("Greeks, open interest and premiums on the observed chain. A dash means no confirmed value.","Греки, открытый интерес и премии в наблюдаемой цепочке. Прочерк означает, что значения нет.")}
    actions={<button type="button" aria-label="CSV ↗" onClick={()=>downloadCsv(filtered,underlying)} className={control+" font-mono text-ui-xs"}>CSV ↗</button>}>
   <div className="flex shrink-0 flex-wrap items-end gap-x-3 gap-y-2 border-b border-graphite-light p-2.5 text-[11px] text-neon-ash">
    <label className="flex flex-col gap-1">{t("Find a contract","Найти контракт")}<input aria-label="Search option contract" placeholder={t("Symbol or strike","Тикер или страйк")} value={q} onChange={e=>{filterChanged();setQ(e.target.value);}} className={control+" w-36 font-mono"}/></label>
    <label className="flex flex-col gap-1">{t("Type","Тип")}<select aria-label="Option type" value={kind} onChange={e=>{filterChanged();setKind(e.target.value);}} className={control}><option value="all">CALL + PUT</option><option value="call">CALL</option><option value="put">PUT</option></select></label>
    <label className="flex flex-col gap-1">{t("Min OI","Мин. OI")}<input aria-label="Minimum open interest" type="number" min="0" step="any" placeholder="—" value={oi} onChange={e=>{filterChanged();setOi(e.target.value);}} className={control+" w-[70px] font-mono"}/></label>
    <label className="flex flex-col gap-1">{t("Max IV width · pp","Макс. спред IV · п.п.")}<input aria-label="Maximum IV width" type="number" min="0" step="any" placeholder="—" value={spread} onChange={e=>{filterChanged();setSpread(e.target.value);}} className={control+" w-24 font-mono"}/></label>
    <label className="flex flex-col gap-1">{t("Order","Сортировка")}<select aria-label="Sort option contracts" value={sort} onChange={e=>{filterChanged();setSort(e.target.value);}} className={control}><option value="expiry">{t("Expiry / strike","Срок / страйк")}</option><option value="oi">{t("Open interest ↓","OI ↓")}</option><option value="spread">{t("IV width ↑","Спред IV ↑")}</option></select></label>
    <label className="flex h-8 items-center gap-1.5"><input type="checkbox" checked={fresh} onChange={e=>{filterChanged();setFresh(e.target.checked);}}/>{t("Fresh","Свежие")} &lt;{seconds}s</label>
    {filterApplied&&<button type="button" onClick={reset} className="h-8 text-accent">{t("Reset","Сбросить")}</button>}
   </div>
   <div className="flex shrink-0 items-center gap-2 px-3 py-1.5 text-[11px] text-neon-ash">
    <span className="font-mono tabular-nums">{filtered.length.toLocaleString("en-US")} / {rows.length.toLocaleString("en-US")} {t("contracts","контрактов")}</span>
    <button type="button" aria-pressed={allFields} onClick={()=>setAllFields(v=>!v)} className="ml-auto rounded px-1 text-accent hover:underline focus-visible:outline focus-visible:outline-1">{allFields?t("Core columns","Основные столбцы"):t("All 13 columns","Все 13 столбцов")}</button>
   </div>
   <div ref={grid} onScroll={captureGrid} tabIndex={0} role="region" aria-label={t("Contract table","Таблица контрактов")} className="max-h-[52vh] shrink-0 overflow-auto focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent" data-contract-grid><table className="w-full border-collapse whitespace-nowrap text-right font-mono text-[11px] tabular-nums">
    <thead className="sticky top-0 z-10 bg-[#10151d] text-neon-ash"><tr>{fields.map(f=><th key={f} scope="col" data-column={f} className={"border-y border-graphite-light px-3 py-2 font-normal "+(f==="sym"?"sticky left-0 bg-[#10151d] text-left":"")}>{LABEL[f][ru?1:0]}</th>)}</tr></thead>
    <tbody>{visible.map(r=><tr key={r.sym} data-symbol={r.sym} className={"border-b border-graphite-light/70 "+(chosen?.sym===r.sym?"bg-accent/[0.07]":"hover:bg-white/[.035]")}>{fields.map(f=><td key={f} data-column={f} className={"px-3 py-1.5 "+(f==="sym"?"sticky left-0 bg-[#080d15] text-left text-cloud":f==="age"&&quoteAge(r.ts,now,seconds)!=="fresh"?"text-amber-300":"text-cloud")}>{cell(r,f)}</td>)}</tr>)}</tbody>
   </table>{!filtered.length&&<p className="space-x-2 p-6 text-center text-xs text-neon-ash">{t("No contracts match these filters.","Нет контрактов по этим фильтрам.")} {filterApplied&&<button onClick={reset} className="text-accent">{t("Reset filters","Сбросить фильтры")}</button>}</p>}</div>
   {filtered.length>0&&<nav aria-label={t("Contract pages","Страницы контрактов")} className="flex shrink-0 flex-wrap items-center gap-2 border-t border-graphite-light px-3 py-1.5 text-[11px] text-neon-ash">
    <span aria-live="polite" className="font-mono tabular-nums">{page.start+1}–{page.end} / {filtered.length}</span>
    <label className="ml-auto inline-flex items-center gap-1.5">{t("Rows","Строк")}<select aria-label="Rows per page" value={page.size} onChange={e=>{setPageSize(Number(e.target.value));goto(0);}} className="h-7 rounded border border-graphite-light bg-blackout px-1 text-cloud">{PAGE_SIZES.map(n=><option key={n}>{n}</option>)}</select></label>
    <button type="button" aria-label="Previous page" disabled={!page.index} onClick={()=>goto(page.index-1)} className="rounded px-1.5 py-1 text-accent disabled:text-neon-pewter">←</button>
    <span className="font-mono tabular-nums">{page.index+1}/{page.pages}</span>
    <button type="button" aria-label="Next page" disabled={page.index===page.pages-1} onClick={()=>goto(page.index+1)} className="rounded px-1.5 py-1 text-accent disabled:text-neon-pewter">→</button>
   </nav>}
  </Panel>
  {chosen&&<section className="shrink-0 rounded-lg border border-graphite-light bg-[#050608]">
   <button type="button" aria-expanded={details} aria-controls="option-contract-detail" onClick={()=>setDetails(x=>!x)} className="flex w-full items-baseline gap-3 px-3 py-2 text-left text-xs focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"><span className="font-medium text-cloud">{t("Contract detail","Карточка контракта")}</span><span className="font-mono text-neon-ash">{chosen.sym}</span><span className="ml-auto text-accent">{details?"−":"+"}</span></button>
   {details&&<div id="option-contract-detail" className="border-t border-graphite-light"><dl className="grid grid-cols-2 gap-px bg-graphite-light sm:grid-cols-4">{[
    ["Δ",chosen.delta],["Γ",chosen.gamma],["Vega",chosen.vega],["Theta",chosen.theta],[t("Bid / base","Bid / база"),chosen.bid],[t("Ask / base","Ask / база"),chosen.ask],[t("Volume / native","Объём / базовая ед."),chosen.volume],["Mark IV %",chosen.iv],["Forward USD",chosen.fwd],[t("Premium × forward","Премия × форвард"),nonnegative(chosen.mark)&&positive(chosen.fwd)?chosen.mark*chosen.fwd:null],[t("Moneyness %","Отклонение страйка, %"),positive(chosen.fwd)?(chosen.strike/chosen.fwd-1)*100:null]
   ].map(([label,v])=><div key={String(label)} className="bg-[#070b11] px-3 py-2"><dt className="text-[10px] text-neon-ash">{label}</dt><dd className="mt-0.5 font-mono text-sm tabular-nums text-cloud">{num(v,5)}</dd></div>)}</dl>
   <div className="flex flex-wrap gap-4 p-3 text-xs text-accent"><a href={`/gex?u=${underlying}`}>GEX ↗</a><a href={`/option-flow?u=${underlying}`}>{t("Traded flow ↗","Фактический поток ↗")}</a><a href={`/options-surface?kind=iv&symbol=${underlying}USDT`}>{t("Surface ↗","Поверхность ↗")}</a></div></div>}
  </section>}
 </div>;
}
