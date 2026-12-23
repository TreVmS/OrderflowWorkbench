"use client";

import {strikeSide as side,type StrikeSide} from "@/lib/options/strikeSide";
import {positive,type Observation} from "@/lib/options/observations";
import { Fragment, useEffect, useMemo, useRef } from "react";
import LineChart, { type Band } from "@/components/options/LineChart";
import { Panel } from "@/components/ui/AnalysisPanel";
import { smilePoints, summarize, type ChainRow, type ChainSummary, type Expiry } from "@/lib/options/analytics";
import {priceLabel} from "@/lib/options/chainSlice";
import {ExpiryPicker} from "./OptionsBar";
import { compactUsd, OPT } from "@/lib/options/format";
import { fmtQty } from "@/lib/orderflow/format";
import { useT, useLocale } from "@/i18n/LocaleProvider";

type Props = {
  asOf:number;
  underlying: string;
  rows: ChainRow[];
  expiries: Expiry[];
  expiry: string;
  onExpiry: (label: string) => void;
  summary: ChainSummary;
  range: number | null;
};

type Line={strike:number;call:StrikeSide;put:StrikeSide;gex:Observation};

export default function StrikesPanel({ underlying, rows, expiries, expiry, onExpiry, summary, range,asOf }: Props) {
  const t = useT();
  const ru=useLocale().locale==="ru";
  const scrollRef = useRef<HTMLDivElement>(null);
  const spotRowRef = useRef<HTMLDivElement>(null);
  const spot = summary.spot;

  const slice = useMemo(() => (expiry === "all" ? rows : rows.filter((r) => r.exp === expiry)), [rows, expiry]);
  const local = useMemo(() => (expiry === "all" ? summary : summarize(slice,{},asOf,{detail:"strikes"})), [slice, expiry, summary,asOf]);

  const lines = useMemo(() => {
    const by = new Map<number, { c: ChainRow[]; p: ChainRow[] }>();
    for (const r of slice) {
      if (range != null && spot > 0 && Math.abs(r.strike / spot - 1) > range) continue;
      const e = by.get(r.strike) ?? { c: [], p: [] };
      (r.kind === 1 ? e.c : e.p).push(r);
      by.set(r.strike, e);
    }
    const gex = new Map(local.strikes.map((s) => [s.strike, s.netGex]));
    const out: Line[] = [...by.entries()].map(([strike, e]) => ({ strike, call: side(e.c), put: side(e.p), gex: gex.get(strike) ?? null }));
    return out.sort((a, b) => b.strike - a.strike);
  }, [slice, local, range, spot]);

  const maxOi = Math.max(1, ...lines.map((l) => Math.max(l.call.oi??0,l.put.oi??0)));
  const maxGex = Math.max(1, ...lines.map((l) => Math.abs(l.gex??0)));
  const spotIdx = lines.findIndex((l) => l.strike < spot);

  useEffect(() => {
    const box = scrollRef.current;
    const row = spotRowRef.current;
    if (!box || !row) return;
    box.scrollTop = row.offsetTop - box.clientHeight / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiry, range, lines.length > 0]);

  const smileExpiry = expiry === "all" ? (summary.front?.label ?? expiries[0]?.label) : expiry;
  const smile = useMemo(() => {
    const r = rows.filter((x) => x.exp === smileExpiry && (range == null || !(spot > 0) || Math.abs(x.strike / spot - 1) <= Math.max(range, 0.15)));
    const pts = smilePoints(r);
    const fwd = r.find(x=>positive(x.fwd))?.fwd ?? spot;
    const otm = (x: ChainRow) => (x.kind === 1 ? x.strike >= fwd : x.strike < fwd);
    const quotes = r.filter((x):x is ChainRow&{bidIv:number;askIv:number}=>otm(x)&&positive(x.bidIv)&&positive(x.askIv)&&x.askIv>=x.bidIv).sort((a, b) => a.strike - b.strike);
    const domain = [...new Set(r.map(x=>x.strike))].sort((a,b)=>a-b);
    const bands: Band[] = [];
    let previous=-2;
    for(const x of quotes) {
      const i=domain.indexOf(x.strike);
      if (i!==previous+1) bands.push({color:"rgba(252,157,106,0.13)",upper:[],lower:[]});
      const band=bands[bands.length-1];
      band.upper.push([x.strike,x.askIv]);
      band.lower.push([x.strike,x.bidIv]);
      previous=i;
    }
    return {
      fwd, domain, bands,
      backed:pts.filter(p=>(p.strike>=fwd?p.call:p.put)!==null).length,
      series: [
        { id: "mark", label: "Mark IV", color: "#fc9d6a", width: 2, dots:true, points: pts.map((p) => [p.strike, p.iv] as [number, number]) },
        { id: "call", label: "Call IV", color: OPT.callText, width: 1, dash: "2 3", points: pts.filter((p) => p.call).map((p) => [p.strike, p.call!] as [number, number]) },
        { id: "put", label: "Put IV", color: OPT.putText, width: 1, dash: "2 3", points: pts.filter((p) => p.put).map((p) => [p.strike, p.put!] as [number, number]) },
      ],
    };
  }, [rows, smileExpiry, range, spot]);

  const ivCell = (v: number | null) => (v != null ? v.toFixed(1) : "—");
  const dCell = (v: number | null) => (v != null ? v.toFixed(2) : "—");
  const cols = "grid-cols-[minmax(68px,1.4fr)_45px_39px_minmax(88px,1fr)_39px_45px_minmax(68px,1.4fr)_minmax(80px,1.3fr)]";

  return (
    <div className="fade-in flex min-h-0 flex-1 gap-2 overflow-hidden p-2 max-lg:flex-col max-lg:overflow-y-auto">
      <Panel
        className="min-h-[420px] min-w-0 flex-[3] max-lg:flex-none max-lg:h-[52vh]"
        title={t("op.tab.strikes")}
        sub={`${lines.length} strikes shown · ${local.totals.callOi!==null&&local.totals.putOi!==null?fmtQty(local.totals.callOi+local.totals.putOi):"—"} ${underlying} OI across selected expiries`}
        actions={<ExpiryPicker aggregate value={expiry} onSelect={onExpiry} expiries={expiries}/>}
      >
        <div className="flex min-h-0 flex-1 overflow-x-auto">
        <div className="flex min-w-[492px] flex-1 flex-col">
        <div className={`grid ${cols} shrink-0 border-b border-graphite-light/70 px-2 py-1.5 text-ui-xs text-neon-ash`}>
          <span className="text-right text-of-buy-text/80">{t("op.chain.callOi")}</span>
          <span className="text-right">IV %</span>
          <span className="text-right">{t("op.chain.callDelta")}</span>
          <span className="text-center text-cloud">{t("op.chain.strike")} $</span>
          <span>{t("op.chain.putDelta")}</span>
          <span>IV %</span>
          <span className="text-of-sell-text/80">{t("op.chain.putOi")}</span>
          <span className="text-center">GEX $ / 1%</span>
        </div>
        <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto">
          {lines.map((l, i) => {
            const callItm = l.strike < spot;
            const putItm = l.strike > spot;
            const isCw = l.strike === local.callWall;
            const isPw = l.strike === local.putWall;
            const gexW = (Math.abs(l.gex??0) / maxGex) * 50;
            return (
              <Fragment key={l.strike}>
                {i === spotIdx && (
                  <div ref={spotRowRef} className="relative flex h-6 items-center justify-center border-y border-white/25 bg-white/[0.06] font-mono text-ui-xs text-whiteout">
                    <span className="rounded bg-white px-1.5 py-px text-ui-xs font-semibold text-black">
                      F · {priceLabel(spot)} USD
                    </span>
                  </div>
                )}
                <div
                  data-strike={l.strike}
                  title={priceLabel(l.strike)+" USD · Call OI "+(l.call.oi??"—")+" · Put OI "+(l.put.oi??"—")+" "+underlying+" · GEX "+(l.gex===null?"—":compactUsd(l.gex)+" USD / 1%")}
                  className={`group grid ${cols} h-[22px] items-center px-2 font-mono text-[11px] tabular-nums transition-colors hover:bg-white/[0.04] ${
                    isCw || isPw ? "bg-white/[0.025]" : ""
                  }`}
                >
                  <div className={`relative flex h-full items-center justify-end pr-1.5 ${callItm ? "bg-of-buy/[0.07]" : ""}`}>
                    <div className="absolute inset-y-[4px] right-0 rounded-l-sm bg-of-buy/40 transition-[width] duration-500" style={{ width: `${((l.call.oi??0)/maxOi) * 100}%` }} />
                    <span className="relative text-cloud">{l.call.oi!==null?fmtQty(l.call.oi):"—"}</span>
                  </div>
                  <span className={`text-right ${callItm ? "bg-of-buy/[0.07]" : ""} leading-[22px] text-of-buy-text/90`}>{ivCell(l.call.iv)}</span>
                  <span className={`text-right ${callItm ? "bg-of-buy/[0.07]" : ""} leading-[22px] text-neon-pewter`}>{dCell(l.call.delta)}</span>
                  <div className="flex items-center justify-center gap-1.5 text-whiteout">
                    {isPw && <span className="rounded bg-of-sell/25 px-1 text-ui-xs font-semibold text-of-sell-text">PW</span>}
                    <span className={isCw || isPw ? "font-semibold" : ""}>{priceLabel(l.strike)}</span>
                    {isCw && <span className="rounded bg-of-buy/25 px-1 text-ui-xs font-semibold text-of-buy-text">CW</span>}
                  </div>
                  <span className={`${putItm ? "bg-of-sell/[0.07]" : ""} leading-[22px] text-neon-pewter`}>{dCell(l.put.delta)}</span>
                  <span className={`${putItm ? "bg-of-sell/[0.07]" : ""} leading-[22px] text-of-sell-text/90`}>{ivCell(l.put.iv)}</span>
                  <div className={`relative flex h-full items-center pl-1.5 ${putItm ? "bg-of-sell/[0.07]" : ""}`}>
                    <div className="absolute inset-y-[4px] left-0 rounded-r-sm bg-of-sell/40 transition-[width] duration-500" style={{ width: `${((l.put.oi??0)/maxOi) * 100}%` }} />
                    <span className="relative text-cloud">{l.put.oi!==null?fmtQty(l.put.oi):"—"}</span>
                  </div>
                  <div className="relative mx-1 flex h-full items-center" title={l.gex===null?"GEX unavailable":compactUsd(l.gex)}>
                    <div className="absolute inset-y-[9px] left-1/2 w-px bg-white/15" />
                    <div
                      className={`absolute inset-y-[5px] rounded-sm transition-all duration-500 ${(l.gex??0) >= 0 ? "bg-of-buy/70" : "bg-of-sell/70"}`}
                      style={(l.gex??0) >= 0 ? { left: "50%", width: `${gexW}%` } : { right: "50%", width: `${gexW}%` }}
                    />
                    <span
                      className={`relative w-full text-ui-xs transition-opacity ${l.gex===null?"opacity-100":"opacity-0 group-hover:opacity-100"} ${(l.gex??0) >= 0 ? "text-left text-of-buy-text" : "text-right text-of-sell-text"}`}
                    >
                      {l.gex===null?"—":compactUsd(l.gex)}
                    </span>
                  </div>
                </div>
              </Fragment>
            );
          })}
        </div>
        </div>
        </div>
      </Panel>
      <Panel className="min-h-[320px] min-w-0 flex-[2] max-lg:flex-none max-lg:h-[44vh]" title={t("op.smile.title", { exp: smileExpiry ?? "—" })} sub={t("op.smile.sub")}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-[11px] text-neon-ash">
          <span style={{color:OPT.callText}}>● Call</span><span style={{color:OPT.putText}}>● Put</span>
          <span className="text-[#fc9d6a]">● Mark IV %</span>
          {smile.fwd>0 && <span>F · {priceLabel(smile.fwd)} USD</span>}
        </div>
        {smile.series[0].points.length ? <LineChart
          className="flex-1"
          series={smile.series}
          bands={smile.bands}
          domain={smile.domain}
          tooltipFormat={v=>v.toFixed(2)+"%"}
          markers={[{ x: smile.fwd, color: OPT.spot, label: "F" }]}
          xFormat={priceLabel}
          yFormat={(v) => `${v.toFixed(0)}%`}
        /> : <p className="m-auto text-xs text-neon-ash">{ru?"Нет значений IV":"No observed IV"}</p>}
        <div className="px-3 pb-2 text-[11px] leading-relaxed text-neon-ash">{t("op.chain.strike")} · USD
          <span className="ml-2">{ru?"Опорные OTM":"OTM marks"} {smile.backed}/{smile.series[0].points.length}</span>
          {smile.series[0].points.length>smile.backed&&<span className="ml-2 text-amber-300">{ru?"Остальные отметки по противоположной стороне":"Other marks use the opposite quoted side"}</span>}
          {range!==null&&<span className="ml-2">±{Math.round(100*Math.max(range,.15))}% F</span>}
        </div>
      </Panel>
    </div>
  );
}
