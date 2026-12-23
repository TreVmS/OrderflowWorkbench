"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import LineChart, {type Series} from "@/components/options/LineChart";
import { Panel } from "@/components/ui/AnalysisPanel";
import { Segmented } from "@/components/ui/WorkspaceControls";
import type { OptTrade } from "@/lib/options/analytics";
import type { CoverageSum } from "@/lib/options/observations";
import { tapeAnchor, tapePage, TAPE_PAGE_SIZE } from "@/lib/options/tapePages";
import { applyTapeScope, openTapeScope, scopeReason, type TapeScope, type TapeSource } from "@/lib/options/tapeScope";
import { completeAmount, hedgeFlow, knownAmount, landingMap, matchesPrint, premiumWalk, tapeCoverage, topContracts, type TapeFilter } from "@/lib/options/tapeMetrics";
import { fmtAge, fmtDte, OPT } from "@/lib/options/format";
import { formatTapeStrike as fmtStrike } from "@/lib/options/tapeStrikeLabel";
import { fmtClock, fmtQty } from "@/lib/orderflow/format";

type Props = { underlying: string; trades: OptTrade[]; spot: number; deltaOf: (sym: string) => number | undefined; scope?: TapeScope; source?: TapeSource };
type View = "activity" | "strikes" | "contracts" | "hedge";
const views: {value:View;label:string}[] = [
  {value:"activity",label:"Activity"}, {value:"strikes",label:"Strikes"}, {value:"contracts",label:"Contracts"}, {value:"hedge",label:"Hedge"},
];
const moneyFormat = new Intl.NumberFormat("en-US", {maximumFractionDigits:2});
const axisFormat = new Intl.NumberFormat("en-US", {notation:"compact", maximumSignificantDigits:5});
const indexFormat = new Intl.NumberFormat("en-US", {maximumFractionDigits:4});
const smallFormat = new Intl.NumberFormat("en-US", {maximumSignificantDigits:3});
function dollars(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  return `${v < 0 ? "−" : ""}$${a>0 && a<.000001 ? a.toExponential(2) : (a>0 && a<1 ? smallFormat : moneyFormat).format(a)}`;
}
const signed = (v:number|null) => v !== null && v > 0 ? "+" + dollars(v) : dollars(v);
const tone = (v:number|null) => v === null || v === 0 ? "text-neon-pewter" : v > 0 ? "text-of-buy-text" : "text-of-sell-text";
const coverage = (b:CoverageSum) => `${b.known}/${b.rows}`;
const gross = (b:CoverageSum) => `${b.known && b.known < b.rows ? "≥ " : ""}${dollars(knownAmount(b))}`;
const none = <p className="p-3 text-xs text-neon-ash">No matching prints in this window.</p>;
const bar = (n:number|null,max:number) => `${n !== null && max > 0 ? 100*Math.abs(n)/max : 0}%`;
function moneyness(t:OptTrade) {
  if(t.index===null)return "—";
  const pct=(t.strike/t.index-1)*100*t.kind;
  return Math.abs(pct)<0.5 ? "ATM" : `${pct>0?"OTM":"ITM"} ${Math.abs(pct).toFixed(1)}%`;
}

/** No axis or synthetic slope when every sample has the same timestamp. */
function TapePlot({series, label, empty, yFormat, height}:{series:Series[];label:string;empty:string;yFormat:(v:number)=>string;height:string}) {
  const withData=series.filter(s=>s.points.length>0);
  if(!withData.length) return <p className="py-3 text-ui-xs text-neon-ash">{empty}</p>;
  const ts=withData[0].points[0][0];
  if(withData.every(s=>s.points[0][0]===ts&&s.points[s.points.length-1][0]===ts)){
    return <div data-single-sample={label} className="my-2 rounded border border-graphite-light/70 bg-graphite-deep/30 px-2 py-1.5">
      <p className="text-ui-xs text-neon-ash">One plotted timestamp · {fmtClock(ts,true)} local</p>
      {withData.map(s=><p key={s.id} className="mt-1 flex items-baseline gap-1.5 text-ui-xs text-neon-pewter">
        <span aria-hidden="true" className="h-1.5 w-1.5 self-center rounded-full" style={{background:s.color}}/>
        {s.label}<span className="ml-auto font-mono tabular-nums text-cloud">{dollars(s.points[s.points.length-1][1])}</span>
      </p>)}
    </div>;
  }
  return <LineChart className={height} series={series} xFormat={v=>fmtClock(v)} yFormat={yFormat}/>;
}

function TapeRow({print:q,delta,large}:{print:OptTrade;delta:number|undefined;large:boolean}) {
  const aggr=q.side===1?"BUY":q.side===-1?"SELL":"—";
  return (
    <tr data-print={q.id} className={`border-b border-graphite-light/30 hover:bg-white/[0.04] ${large?"bg-white/[0.025]":""}`}>
      <td className="whitespace-nowrap px-2 py-1 text-neon-ash" title={q.timeSource==="exchange"?"Exchange execution time":q.timeSource==="receipt"?"Receipt time; execution time unavailable":"Time provenance unavailable"}>{fmtClock(q.ts,true)}{q.timeSource!=="exchange"?"*":""}</td>
      <td className="whitespace-nowrap px-2 py-1 text-cloud" title={q.sym} aria-label={`${q.kind===1?"Call":"Put"} strike ${fmtStrike(q.strike)}, expires ${q.exp}`}>
        <span className={q.kind===1?"text-of-buy-text":"text-of-sell-text"}>{q.kind===1?"C":"P"}</span>{" "}{fmtStrike(q.strike)} <span className="text-neon-ash">{q.exp}</span>
        {q.block&&<span className="ml-1 rounded bg-white/10 px-1 text-neon-pewter">BLOCK</span>}
      </td>
      <td className={`px-2 text-right ${tone(q.side)}`} data-col="side" aria-label={q.side===null?"Aggressor unreported":aggr}>{aggr}</td>
      <td className="px-2 text-right">{fmtQty(q.size)}</td>
      <td className="px-2 text-right" data-col="unit" title={q.price===null?undefined:`Base-equivalent execution price: ${q.price}`}>{dollars(q.unitUsd)}</td>
      <td className="px-2 text-right font-medium text-cloud" data-col="gross">{dollars(q.premium)}</td>
      <td className="px-2 text-right">{q.iv===null?"—":q.iv.toFixed(1)}</td>
      <td className="px-2 text-right" title="Latest available chain delta, not the execution-time delta.">{delta==null?"—":delta.toFixed(2)}</td>
      <td className="whitespace-nowrap px-2 text-right text-neon-ash">{moneyness(q)} · {q.timeSource==="exchange"?fmtDte((q.expTs-q.ts)/86_400_000):"—"}</td>
    </tr>
  );
}

export default function FlowPanel({ underlying, trades, spot, deltaOf, scope=openTapeScope, source }:Props) {
  const [kind,setKind]=useState<TapeFilter["kind"]>("all");
  const [minPremium,setMin]=useState(0),[blocksOnly,setBlocks]=useState(false),[windowMin,setWindow]=useState(60);
  const [view,setView]=useState<View>("activity"),[now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),5000);return()=>clearInterval(t);},[]);
  const end=useMemo(()=>Math.max(now,Date.now()),[trades,now]);
  const rawWindow=useMemo(()=>trades.filter(q=>q.ts<=end+2000&&(!windowMin||q.ts>=end-windowMin*60_000)),[trades,windowMin,end]);
  const scoped=useMemo(()=>applyTapeScope(rawWindow,scope),[rawWindow,scope]);
  const inWindow=scoped.matches;
  const filtered=useMemo(()=>inWindow.filter(q=>matchesPrint(q,{kind,minPremium,blocksOnly})),[inWindow,kind,minPremium,blocksOnly]);
  const metrics=useMemo(()=>tapeCoverage(filtered),[filtered]);
  const largeCut=useMemo(()=>{
    const prices=inWindow.flatMap(q=>q.premium===null?[]:[q.premium]).sort((a,b)=>a-b);
    return Math.max(25_000,prices[Math.floor(prices.length*0.95)]??0);
  },[inWindow]);
  const net=completeAmount(metrics.directional);
  const pageContext=JSON.stringify([underlying,kind,minPremium,blocksOnly,windowMin,scope.range,scope.maxDte,[...scope.expiryTimes].sort((a,b)=>a-b)]);
  const [cursor,setCursor]=useState<{context:string;anchor:ReturnType<typeof tapeAnchor>}|null>(null);
  const grid=useRef<HTMLDivElement>(null);
  const rangeLabel=useId();
  const activeAnchor=cursor?.context===pageContext?cursor.anchor:null;
  const page=useMemo(()=>tapePage(filtered,activeAnchor),[filtered,activeAnchor]);
  const [navRevision,setNavRevision]=useState(0);
  const navigate=(anchor:ReturnType<typeof tapeAnchor>|null)=>{
    setCursor(anchor?{context:pageContext,anchor}:null);
    setNavRevision(r=>r+1);
  };
  useLayoutEffect(()=>{
    // Reset after the replacement rows have committed. Cancels an in-flight
    // native End/PageDown scroll with a fresh scrollport only on deliberate navigation.
    if(!navRevision||!grid.current)return;
    grid.current.focus({preventScroll:true});
    grid.current.scrollTo({top:0,behavior:"instant"});
  },[navRevision]);
  useEffect(()=>{
    // Deliberately reset only for a new filter/instrument, never for a new print.
    setCursor(null);
    if(grid.current)grid.current.scrollTop=0;
  },[pageContext]);
  const longTape=page.rows.length>12;
  const stacks=useMemo(()=>view==="contracts"?topContracts(filtered):[],[filtered,view]);
  const [pickedExpiry,setPickedExpiry]=useState<{underlying:string;label:string}|null>(null);
  const expiry=pickedExpiry?.underlying===underlying?pickedExpiry.label:null;
  const mapScope=JSON.stringify([pageContext,expiry]);
  const [strikePage,setStrikePage]=useState<{scope:string;page:number}|null>(null);
  const selectedPage=strikePage?.scope===mapScope?strikePage.page:0;
  const map=useMemo(()=>view==="strikes"?landingMap(filtered,{expiry,page:selectedPage}):null,[filtered,view,expiry,selectedPage]);
  const charts=useMemo(()=>{
    if(view!=="activity")return null;
    const c=premiumWalk(filtered), index:[number,number][]=[];
    let last=-Infinity;
    for(const q of [...inWindow].sort((a,b)=>a.ts-b.ts)){
      if(q.index!==null&&q.ts-last>=1000){index.push([q.ts,q.index]);last=q.ts;}
    }
    return {index:[{id:"index",label:`${underlying} index`,color:OPT.spot,points:index,dots:index.length===1}],
      premiums:[{id:"calls",label:"Observed call premium",color:OPT.call,points:c.calls,dots:c.calls.length===1},
        {id:"puts",label:"Observed put premium",color:OPT.put,points:c.puts,dots:c.puts.length===1}]};
  },[view,filtered,inWindow,underlying]);
  const hedge=useMemo(()=>view!=="hedge"?[]:[5,15,60].map(minutes=>({minutes,
    ...hedgeFlow(trades.filter(q=>q.ts>=end-minutes*60_000&&q.ts<=end+2000&&scopeReason(q,scope)==="match"&&matchesPrint(q,{kind,minPremium,blocksOnly})),deltaOf)})),
    [view,trades,end,kind,minPremium,blocksOnly,deltaOf,scope]);
  const last=inWindow.reduce<number|null>((v,q)=>v===null||q.ts>v?q.ts:v,null);

  return <section aria-label="Options tape" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-graphite-light px-3 py-2">
      <Segmented label="Prints" value={kind} onChange={setKind} options={[{value:"all",label:"All"},{value:"calls",label:"Calls"},{value:"puts",label:"Puts"}]}/>
      <label className="flex items-center gap-1 text-ui-xs text-neon-ash">Premium
        <select aria-label="Minimum observed premium" className="rounded border border-graphite-light bg-graphite-deep px-1.5 py-1 text-cloud" value={minPremium} onChange={e=>setMin(Number(e.target.value))}>
          {[[0,"Any"],[1000,"≥ $1K"],[10000,"≥ $10K"],[50000,"≥ $50K"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <Segmented label="Window" value={windowMin} onChange={setWindow} options={[{value:15,label:"15m"},{value:60,label:"1h"},{value:0,label:"Loaded"}]}/>
      <label className="flex items-center gap-1.5 text-ui-xs text-neon-pewter"><input type="checkbox" checked={blocksOnly} onChange={e=>setBlocks(e.target.checked)}/>Blocks only</label>
      <span className="ml-auto whitespace-nowrap font-mono text-ui-xs text-neon-ash">{last===null ? source?.state === "loading" ? "Waiting for the feed…" : source?.state === "unavailable" ?
        "Feed unavailable" : source?.state === "ready" ? "No prints returned" : "No print yet" :`Last print ${fmtAge(Math.max(0,now-last))}`}</span>
    </div>

    {source && source.state!=="ready" && <p role="status" data-tape-source={source.state} className="shrink-0 border-b border-graphite-light px-3 py-1.5 text-xs text-neon-pewter">
      {source.state==="loading"?"Reading the execution feed…":source.state==="retained"?"Execution feed unavailable. Showing previously received prints while reconnecting.":"Execution feed unavailable. No prints received; retrying automatically."}
    </p>}
    <div className="grid shrink-0 grid-cols-2 gap-3 border-b border-graphite-light bg-graphite-deep/30 px-3 py-2 text-ui-xs sm:grid-cols-4">
      <div><p className="text-neon-ash">Gross premium</p><p data-metric="gross" className="font-mono text-[13px] tabular-nums text-cloud">{gross(metrics.gross)}</p></div>
      <div title="Bought calls and sold puts are positive. Net is withheld if any selected print lacks direction or premium.">
        <p className="text-neon-ash">Net signed premium</p><p data-metric="net" className={`font-mono text-[13px] tabular-nums ${tone(net)}`}>{signed(net)}</p>
      </div>
      <div><p className="text-neon-ash">Priced / prints</p><p data-metric="priced" className="font-mono text-[13px] tabular-nums text-cloud">{!trades.length && source && source.state !== "ready" ? "—" : coverage(metrics.gross)}</p></div>
      <div title={`Aggressor reported: ${metrics.side}/${filtered.length}. Signed requires both premium and aggressor.`}>
        <p className="text-neon-ash">Signed / prints</p><p data-metric="directed" className="font-mono text-[13px] tabular-nums text-cloud">{!trades.length && source && source.state !== "ready" ? "—" : coverage(metrics.directional)}</p>
      </div>
    </div>

    <div className={`grid min-h-0 flex-1 content-start gap-2 p-2 xl:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)] ${longTape?"xl:content-stretch xl:grid-rows-[minmax(0,1fr)]":"xl:items-start"}`}>
      <Panel title="Executions" sub={`${underlying} · Deribit · newest first`} actions={<div className="flex flex-wrap items-center justify-end gap-1">
        <span id={rangeLabel} data-page-range className="mr-1 whitespace-nowrap font-mono text-ui-xs tabular-nums text-neon-pewter">
          {!trades.length && source && source.state !== "ready" ? "—" : filtered.length?`${page.start+1}–${page.end} of ${filtered.length}`:"0 of 0"}
        </span>
        {(filtered.length>TAPE_PAGE_SIZE||activeAnchor)&&<div role="group" aria-label="Execution pages" className="inline-flex items-center gap-0.5">
          {[{label:"Latest",name:"Latest executions",disabled:!activeAnchor,to:null},{label:"Newer",name:"Newer executions",disabled:!page.hasNewer,to:page.newer},
            {label:"Older",name:"Older executions",disabled:!page.hasOlder,to:page.older}].map(item=><button type="button" key={item.name} aria-label={item.name}
              disabled={item.disabled} onClick={()=>navigate(item.to)} className="rounded border border-graphite-light px-1.5 py-0.5 text-ui-xs text-cloud hover:bg-white/10 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40">{item.label}</button>)}
        </div>}
      </div>} className={longTape?"h-[clamp(280px,51vh,620px)] min-w-0 xl:h-auto xl:min-h-0":"min-w-0 max-h-[58vh]"}>
        <div key={pageContext+":"+navRevision} ref={grid} className="min-h-0 flex-1 overflow-auto [overflow-anchor:none]" role="region" aria-label="Execution table" aria-describedby={rangeLabel} tabIndex={0}>
          <table className="w-full whitespace-nowrap text-left font-mono text-ui-xs tabular-nums text-neon-pewter">
            <thead className="sticky top-0 z-[1] border-b border-graphite-light bg-[#090c12] text-neon-ash">
              <tr>{["Time · local","Contract","Side",`Size · ${underlying}`,"Unit · $","Premium","IV %","Δ now","Moneyness · DTE"].map((v,i)=>
                <th scope="col" className={`px-2 py-1.5 font-normal ${i>1?"text-right":""}`} key={v}>{v}</th>)}</tr>
            </thead>
            <tbody>{page.rows.map(q=><TapeRow key={JSON.stringify([q.sym,q.id])} print={q} delta={deltaOf(q.sym)} large={q.premium!==null&&q.premium>=largeCut}/>)}</tbody>
          </table>
          {!filtered.length && (source?.state==="loading"||source?.state==="unavailable"?null:!trades.length&&source?.state==="ready"?<p className="p-3 text-xs text-neon-ash">No executions returned by the source.</p>:none)}
        </div>
        {(filtered.length>TAPE_PAGE_SIZE||activeAnchor)&&<p className="shrink-0 border-t border-graphite-light/40 px-2 py-1 text-ui-xs text-neon-pewter">
          {activeAnchor?(page.anchorLost?"The anchored print left this window; showing the nearest loaded page.":"Reviewing older prints; new executions do not move the first row."):"Following the latest executions."} Totals cover all {filtered.length} filtered prints, not just this page.
        </p>}
        <p className="shrink-0 border-t border-graphite-light/60 px-2 py-1.5 text-ui-xs leading-snug text-neon-ash">
          — not observed · ≥ priced subtotal · * unverified execution time · USD and USDC at par. Coverage is for identifiable, loaded prints. {source?.rejected? `${source.rejected} raw row(s) rejected on the last poll. `:""}
          {(scope.range>0 || scope.maxDte>0 || scope.expiryTimes.size>0) && <span data-tape-scope>Instrument scope: {inWindow.length}/{rawWindow.length} match; {scoped.outside} outside; {scoped.unobservable} lack required observations. </span>} {metrics.legacy>0&&`${metrics.legacy} legacy prints: ambiguous buys and zeros are withheld. `}
          {minPremium>0&&"Premium filter excludes unpriced prints."}
        </p>
      </Panel>
      <Panel title="Flow analysis" actions={<select aria-label="Flow analysis view" value={view} onChange={e=>setView(e.target.value as View)} className="rounded border border-graphite-light bg-graphite-deep px-1.5 py-1 text-ui-xs text-cloud">{views.map(v=><option key={v.value} value={v.value}>{v.label}</option>)}</select>} className={longTape?"min-h-[255px] min-w-0 xl:min-h-0":"min-w-0 max-h-[64vh]"}>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {charts&&<>
            <h4 className="text-xs font-medium text-cloud">Execution-time index</h4>
            <p className="text-ui-xs text-neon-ash">All prints in the time window, no current-price substitution.</p>
            <TapePlot series={charts.index} label="index" empty="No index observations." height="h-[110px]" yFormat={v=>indexFormat.format(v)}/>
            <h4 className="mt-2 text-xs font-medium text-cloud">Cumulative priced premium</h4>
            <p className="font-mono text-ui-xs text-neon-ash">Calls {gross(metrics.calls)} · Puts {gross(metrics.puts)}</p>
            <TapePlot series={charts.premiums} label="premium" empty="No priced prints." height="h-[120px]" yFormat={v=>axisFormat.format(v)}/>
          </>}
          {view==="contracts"&&<>
            <h4 className="text-xs font-medium text-cloud">Contracts by observed premium</h4><p className="mb-2 text-ui-xs text-neon-ash">Ranked by priced prints, not inferred turnover. Net requires full coverage.</p>
            {!stacks.length&&none}
            {stacks.map(({trade:q,coverage:c})=>{
              const v=completeAmount(c.directional);
              return <div key={q.sym} title={`Priced ${coverage(c.gross)} · signed ${coverage(c.directional)}`} className="relative my-1 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2 rounded px-1 py-1 font-mono text-ui-xs">
                <div className="absolute inset-y-0 left-0 rounded bg-accent/10" style={{width:bar(knownAmount(c.gross),knownAmount(stacks[0].coverage.gross)??0)}}/>
                <span className="relative truncate text-cloud">{q.sym}</span><span className="relative text-neon-pewter">{gross(c.gross)}</span><span className={`relative ${tone(v)}`}>{signed(v)}</span>
              </div>;
            })}
          </>}
          {map&&<>
            <h4 className="text-xs font-medium text-cloud">Signed premium by expiry and strike</h4>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-ui-xs text-neon-ash">
              <label className="inline-flex items-baseline gap-1">Maturity
                <select aria-label="Strike map maturity" value={expiry??""} onChange={e=>{setPickedExpiry(e.target.value?{underlying,label:e.target.value}:null);setStrikePage(null);}}
                  className="rounded border border-graphite-light bg-graphite-deep px-1.5 py-1 text-cloud">
                  <option value="">Nearest 8</option>{expiry&&!map.availableExpiries.includes(expiry)&&<option value={expiry}>{expiry} · no prints</option>}
                  {map.availableExpiries.map(e=><option key={e} value={e}>{e}</option>)}
                </select>
              </label>
              {map.pages>1&&<label className="inline-flex items-baseline gap-1">Strike ranks
                <select aria-label="Strike rank group" value={map.page} onChange={e=>setStrikePage({scope:mapScope,page:Number(e.target.value)})}
                  className="rounded border border-graphite-light bg-graphite-deep px-1.5 py-1 text-cloud">
                  {Array.from({length:map.pages},(_,i)=><option value={i} key={i}>{i*16+1}–{Math.min((i+1)*16,map.totalStrikes)}</option>)}
                </select>
              </label>}
            </div>
            <p data-map-coverage className="mt-1 text-ui-xs text-neon-pewter">{map.exps.length}/{map.availableExpiries.length} maturities · strike ranks {map.firstRank}–{map.lastRank}/{map.totalStrikes} by observed premium · {map.visiblePrints}/{map.totalPrints} filtered prints plotted.</p>
            <p className="mb-2 text-ui-xs text-neon-ash">Blue + · red − · 0 observed zero · ? incomplete · blank no prints. Colours scale to visible signed cells.</p>
            {map.exps.length===0?expiry?<p className="py-2 text-xs text-neon-ash">No prints for {expiry} in this selection.</p>:none:<div className="overflow-x-auto" role="region" aria-label="Strike heatmap, scroll to see all strikes" tabIndex={0}><table className="w-full border-separate border-spacing-px text-center font-mono text-[10px]">
              <thead><tr><th>Expiry</th>{map.ladder.map(({trade:q})=><th key={q.strike} scope="col" className="px-0.5 font-normal text-neon-ash">{fmtStrike(q.strike)}</th>)}</tr></thead>
              <tbody>{map.exps.map(e=><tr key={e}><th scope="row" className="pr-1 text-left font-normal text-neon-pewter">{e}</th>{map.ladder.map(({trade:q})=>{
                const cell=map.cells.get(`${e}|${q.strike}`),v=cell?completeAmount(cell.coverage.directional):null;
                const bg=v===null?"rgba(255,255,255,.025)":v===0?"rgba(255,255,255,.14)":`rgba(${v>0?OPT.callRgb:OPT.putRgb},${0.18+0.76*Math.sqrt(Math.abs(v)/map.maxAbs)})`;
                const detail=cell?`${e} · ${fmtStrike(q.strike)} · Net ${signed(v)} · signed ${coverage(cell.coverage.directional)} · gross ${gross(cell.coverage.gross)}`:"No prints";
                return <td key={q.strike} data-cell-state={!cell?"empty":v===null?"unknown":v===0?"zero":v>0?"positive":"negative"} aria-label={detail}
                  className="h-5 rounded-[2px] text-cloud" style={{background:bg}} title={detail}>{!cell?"":v===null?"?":v===0?"0":v>0?"+":"−"}</td>;
              })}</tr>)}</tbody>
            </table></div>}
            {map.top.length>0&&<p className="mt-2 text-ui-xs text-neon-ash">Largest visible cells: {map.top.map(({trade:t,coverage:c})=>`${fmtStrike(t.strike)} ${t.exp} ${gross(c.gross)}`).join(" · ")}</p>}
            <h4 className="mt-3 text-xs font-medium text-cloud">Visible strike ladder</h4>
            <div className="grid grid-cols-[1fr_auto_1fr] gap-x-2 gap-y-1 py-1 text-right font-mono text-ui-xs">
              <span className="text-neon-ash">Puts</span><span className="text-center text-neon-ash">Strike</span><span className="text-left text-neon-ash">Calls</span>
              {map.ladder.map(({trade:q,coverage:c})=><div className="contents" key={q.strike}><span className="text-of-sell-text">{gross(c.puts)}</span><span className={`text-center ${spot>0&&Math.abs(q.strike/spot-1)<.004?"text-whiteout":"text-neon-ash"}`}>{fmtStrike(q.strike)}</span><span className="text-left text-of-buy-text">{gross(c.calls)}</span></div>)}
            </div>
          </>}
          {view==="hedge"&&<>
            <h4 className="text-xs font-medium text-cloud">Indicative delta hedge</h4><p className="mb-2 text-ui-xs leading-snug text-neon-ash">Aggressor × latest chain delta × size, not actual dealer holdings. USD uses execution-time index. These windows use the print filters, independently of the tape window.</p>
            <table className="w-full text-right font-mono text-ui-xs"><thead className="text-neon-ash"><tr>{["Window",underlying,"USD","USD coverage"].map(c=><th key={c} className="py-1 font-normal">{c}</th>)}</tr></thead><tbody>
              {hedge.map(h=><tr key={h.minutes} className="border-t border-graphite-light/60"><td className="py-2 text-neon-pewter">{h.minutes}m</td><td className={tone(h.units)} title={`Units coverage: ${h.observations}/${h.total}`}>{h.units===null?"—":(h.units>0?"+":"")+fmtQty(h.units)}</td><td className={tone(h.usd)}>{signed(h.usd)}</td><td className="text-neon-ash">{h.usdObservations}/{h.total}</td></tr>)}
            </tbody></table>
          </>}
        </div>
      </Panel>
    </div>
  </section>;
}
