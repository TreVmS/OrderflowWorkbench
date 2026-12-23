"use client";


import { useState, type ReactNode } from "react";
import { fmtUsd } from "@/lib/formatUsd";
import { useLocale } from "@/i18n/LocaleProvider";
import type { MarketOverviewAnalytics, OverviewIssue } from "@/lib/marketOverviewAnalytics";
import {
  BREADTH_EDGES, BREADTH_FLAT_PCT, breadthBucket, breadthBucketLabels,
  fundingApr,
  positioningPoints,
  type Breadth,
  type MarketDerivs,
  type MarketRow,
  type Quadrant,
  type RegimeRead,
} from "@/lib/marketBoard";
import type { MarketCopy, MarketCopyKey } from "./marketCopy";
import { Metric as Tile, Term, Segmented } from "@/components/ui/kit";
import { Panel, Signed, shortSymbol, signed, toneClass } from "./marketUi";
import type { Selection } from "./StressPanel";

import { BreadthScale } from "./BreadthScale";
import breadthCss from "./Breadth.module.css";

type OnSelect = (s: Selection) => void;

export function RegimeStrip({ b, oi, regime, c, sectionId, action, overview = false, analytics, analyticsPending = false }: {
  b: Breadth; oi: { pct: number | null; covered: number }; regime: RegimeRead; c: MarketCopy; sectionId?: string; action?: ReactNode;
  /** New overview tiles belong only to the standalone route. Pinned Dashboard keeps its own query and layout. */
  overview?: boolean; analytics?: MarketOverviewAnalytics; analyticsPending?: boolean;
}) {
  return (
    <div id={sectionId} className="flex flex-col gap-1">
      {overview
        ? <OverviewValuationTiles b={b} oi={oi} regime={regime} c={c} data={analytics} pending={analyticsPending} />
        : <RegimeTiles b={b} oi={oi} regime={regime} c={c} />}
      {!overview && (action?<div className="flex items-center justify-between gap-2 pl-1">
        <p className="text-ui-xs text-neon-pewter">* {c("regimeCaveat")}</p>{action}
      </div>:<p className="text-ui-xs text-neon-pewter">* {c("regimeCaveat")}</p>)}
    </div>
  );
}

const issueText = (issue: OverviewIssue | null | undefined, ru: boolean) => {
  switch (issue) {
    case "pending": return ru ? "Загрузка…" : "Loading…";
    case "source-unavailable": return ru ? "Нет связи с источником" : "Source unavailable";
    case "stale": return ru ? "Нет свежего часа" : "Waiting for fresh data";
    case "missing-hours": return ru ? "Нет полных 24 ч" : "Missing closed hours";
    case "baseline-incomplete": return ru ? "Мало истории" : "Short baseline";
    case "not-enough-pairs": return ru ? "Недостаточно пар" : "Insufficient matched pairs";
    default: return ru ? "Недоступно" : "Unavailable";
  }
};

function dayStamp(asOf: string | null | undefined) {
  return asOf ? asOf.slice(0, 16).replace("T"," ") + " UTC" : "—";
}

function MoodHistory({ days, ru }: { days: NonNullable<MarketOverviewAnalytics["btcMood"]["days"]>; ru: boolean }) {
  if (!days.some(p => p.value != null)) return null;
  let d = "", connected = false;
  const points: { x: number; y: number; date: string }[] = [];
  const label = days.map(p => `${p.day}: ${p.value === null ? "—" : p.value.toFixed(0)}`).join(" · ");
  days.forEach((point, i) => {
    if (point.value === null) { connected = false; return; }
    const x = 4 + i*12, y = 20 - (point.value/100)*16;
    d += `${connected ? "L" : "M"}${x},${y}`;
    points.push({x,y,date:point.day});
    connected = true;
  });
  return <svg className="h-6 w-[52px] shrink-0 text-[#8aaff1] xl:w-[74px]" viewBox="0 0 80 24" role="img"
    aria-label={`${ru ? "Семь закрытых дней UTC" : "Last seven completed UTC days"} · ${label}`}>
    <path d="M4,12H76" stroke="currentColor" strokeOpacity=".24" strokeDasharray="2 3"/>
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5"/>
    {points.map(({x,y,date}) => <circle key={date} cx={x} cy={y} r="1.35" fill="currentColor"/>)}
  </svg>;
}

function OverviewValuationTiles({ b, oi, regime, c, data, pending }: {
  b: Breadth; oi: { pct: number | null; covered: number }; regime: RegimeRead; c: MarketCopy;
  data?: MarketOverviewAnalytics; pending: boolean;
}) {
  const ru = useLocale().locale === "ru";
  const mood = data?.btcMood, rv = data?.btcVolatility, alt = data?.altCorrelation;
  const basis = pending ? "pending" : "source-unavailable";
  const tone = regime.tone === "bull" ? "text-bull" : regime.tone === "bear" ? "text-bear" : "text-whiteout";
  const where = ru ? "Feed Gold · часовые данные до" : "Feed Gold · hourly data through";
  const hours = (n: number) => ru ? `${n}/24 час.` : `${n}/24 hours`;
  const days = (n: number) => ru ? `${n}/30 дней` : `${n}/30 days`;
  const fngModel = ru
    ? "Внутренний индекс BTC, не опрос и не внешний Fear & Greed. Среднее двух показателей: перцентиль 24ч знаковой лог-доходности к 30 предыдущим полным суткам и доля положительных квадратов часовых доходностей. Если все доходности нулевые, индекс 50. Линия: семь завершённых дней UTC."
    : "Internal BTC index, not survey sentiment or an external Fear & Greed score. Mean of the signed 24h log return's percentile versus the prior 30 complete windows and the positive share of squared hourly returns. Fully flat returns give 50. Line: seven completed UTC days.";
  const rvModel = ru
    ? "24ч волатильность: 100 × корень из суммы квадратов 24 часовых лог-доходностей; без пересчёта в годовую. Перцентиль по 30 предшествующим 24ч окнам того же UTC-среза."
    : "24h realized volatility: 100 × square root of the sum of 24 squared hourly log returns; not annualized. Percentile against the prior 30 same-clock 24h windows.";
  const altTitle = ru
    ? "Медианная корреляция Пирсона часовых лог-доходностей с BTC. Только совпадающие 168 часов; не менее четырёх из пяти: ETH, SOL, XRP, BNB, DOGE."
    : "Median Pearson correlation of hourly log returns versus BTC, using the same 168 hours; at least four of ETH, SOL, XRP, BNB, DOGE.";
  const oiMethod = ru
    ? "Открытый интерес, наблюдаемый в расчёте Feed, в USD. Изменение USD может включать движение цены. Для изменения в позициях нужны сопоставимые размеры контрактов и маркировочные цены обоих часов; здесь они не подтверждены."
    : "Observed open interest in Feed USD notional. USD changes can include price moves. Position-only changes need matched contract sizes and marks at both times; not confirmed here.";
  const volumeMethod = ru
    ? "Сообщённый оборот за 24 часа. Перцентиль не считается: в историческом агрегате не подтверждён одинаковый состав бирж и инструментов."
    : "Reported 24-hour turnover. No percentile: the historical aggregate does not verify the same contributing venues and instruments.";
  return <div className="desk-metrics" data-market-valuation="">
    <Tile className="regime-title" label={c("regime")} value={c(`regime.${regime.key}` as MarketCopyKey)} valueClass={tone}
      text sub={<span className={breadthCss.summary}>
        <BreadthScale b={b} c={c}/>
        <span title={c("breadthKnown",{n:b.total,m:b.universe})}>
          {b.pctUp == null ? c("breadthKnown",{n:b.total,m:b.universe}) : <><span>{b.pctUp.toFixed(0)}%</span> {c("rising")}</>}
        </span>
      </span>} title={c("regimeRule")}/>
    <Tile className="market-mood-tile" label={ru ? "BTC: страх и жадность" : "BTC Fear & Greed"}
      value={<span data-overview-mood-value="" className="flex items-center justify-between gap-1">
        <span>{mood?.value == null ? "—" : mood.value.toFixed(0)}</span>{mood && <MoodHistory days={mood.days} ru={ru}/>}
      </span>}
      sub={mood?.value == null ? (mood?.issue==="baseline-incomplete" ? days(mood.baselineDays) : issueText(mood?.issue ?? basis,ru)) : ru ? "Внутр. · 0–100" : "Internal · 0–100"}
      title={`${fngModel} ${where} ${dayStamp(mood?.asOf)} · ${hours(mood?.observedHours ?? 0)} · ${days(mood?.baselineDays ?? 0)}`}/>
    <Tile label={ru ? "Волатильность BTC · 24ч" : "BTC volatility · 24h"}
      value={<span data-overview-rv-value="">{rv?.value == null ? "—" : `${rv.value.toFixed(2)}%`}</span>}
      sub={rv?.value == null ? (rv?.issue==="missing-hours" ? hours(rv.observedHours) : issueText(rv?.issue ?? basis,ru))
        : rv.percentile == null ? (ru ? `Перц. — · ${days(rv.baselineDays)}` : `Rank — · ${days(rv.baselineDays)}`)
          : `P${rv.percentile.toFixed(0)} · ${days(rv.baselineDays)}`}
      title={`${rvModel} ${where} ${dayStamp(rv?.asOf)} · ${hours(rv?.observedHours ?? 0)}.`}/>
    <Tile label={ru ? "Альты / BTC · 7д" : "Alts / BTC · 7d"}
      value={<span data-overview-alt-correlation="">{alt?.value == null ? "—" : alt.value.toFixed(2)}</span>}
      sub={alt?.value == null ? `${alt?.covered ?? 0}/${alt?.expected ?? 5} · ${issueText(alt?.issue ?? basis,ru)}`
        : ru ? `Пар: ${alt.covered}/${alt.expected} · 168 ч` : `${alt.covered}/${alt.expected} pairs · 168h`}
      title={`${altTitle} ${where} ${dayStamp(alt?.asOf)}${alt?.pairs.length
        ? " · " + alt.pairs.map(x=>`${shortSymbol(x.symbol)} ${x.observedHours}/168${x.value === null ? " (—)" : ""}`).join(" · ") : ""}`}/>
    <Tile label={c("volume")} value={fmtUsd(b.totalVol)}
      sub={<><span data-overview-volume-rank="">{ru ? "Перц. недоступен" : "Rank unavailable"}</span> · {b.volCovered}/{b.universe}</>}
      title={volumeMethod}/>
    <Tile label={c("openInterest")} value={fmtUsd(b.totalOi)}
      sub={<><span>USD Δ {oi.pct == null ? "—" : signed(oi.pct,1)} · {oi.covered}</span>
        {" · "}<span data-overview-oi-neutral="">{ru ? "Без цены —" : "Price-neutral —"}</span></>}
      title={`${oiMethod} ${ru ? "Сумма OI" : "OI total"}: ${b.oiCovered}/${b.universe}; ${ru ? "USD Δ по" : "USD Δ on"} ${oi.covered} ${ru ? "инструментам" : "instruments"}.`}/>
  </div>;
}

function RegimeTiles({ b, oi, regime, c }: { b: Breadth; oi: { pct: number | null; covered: number }; regime: RegimeRead; c: MarketCopy }) {
  const tone = regime.tone === "bull" ? "text-bull" : regime.tone === "bear" ? "text-bear" : "text-whiteout";
  const fApr = fundingApr(b.oiWeightedFunding);
  return (
    <div className="desk-metrics">
      <Tile
        className="regime-title"
        label={`${c("regime")} *`}
        value={c(`regime.${regime.key}` as MarketCopyKey)}
        valueClass={tone}
        text
        sub={c("regimeLine", { up: b.pctUp == null ? "—" : `${b.pctUp.toFixed(0)}%`, oi: signed(oi.pct, 1) })}
        title={c("regimeRule")}
      />
      <Tile
        label={c("openInterest")}
        value={fmtUsd(b.totalOi)}
        sub={<span>{c("reportedCoverage",{n:b.oiCovered,m:b.universe})} · {c("oiDelta", { v: signed(oi.pct), n: oi.covered })}</span>}
      />
      <Tile
        label={c("volume")}
        value={fmtUsd(b.totalVol)}
        sub={<span>{c("reportedCoverage",{n:b.volCovered,m:b.universe})} · {c("turnover", {v:b.turnoverRatio != null ? `${b.turnoverRatio.toFixed(2)}×` : "—"})} ({b.turnoverMatched}/{b.universe})</span>}
      />
      <Tile
        label={c("breadthAdvance")}
        value={<span className={toneClass(b.total ? b.up - b.down : null)}>{b.pctUp == null ? "—" : `${b.pctUp.toFixed(0)}%`}</span>}
        sub={<span className={breadthCss.summary}>
          <BreadthScale b={b} c={c}/>
          <span>{c("breadthKnown",{n:b.total,m:b.universe})}</span>
        </span>}
      />
      <Tile
        label={c("median")}
        value={<Signed value={b.median} />}
        sub={c("volWeighted", { v: signed(b.volWeighted) })}
      />
      <Tile
        label={c("funding")}
        value={<span className={toneClass(b.oiWeightedFunding)}>{b.oiWeightedFunding == null ? "—" : `${(b.oiWeightedFunding * 100).toFixed(4)}%`}</span>}
        sub={<><Term title={c("fundingExtremesHint")}>APR · 8h</Term> {signed(fApr, 1)} · <span title={c("fundingLine", { pos: b.fundingPos, neg: b.fundingNeg })}>{b.fundingPos}↑ {b.fundingNeg}↓</span></>}
      />
    </div>
  );
}

export function Distribution({ b, rows, c, onSelect, numbered = true, action }: { b: Breadth; rows: MarketRow[]; c: MarketCopy; onSelect?: OnSelect; numbered?: boolean; action?:ReactNode }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...b.histogram);
  const bucket = (i:number) => rows.filter(r => breadthBucket(r.chg24) === i);
  // Hover can outlive a refetch replacing the board. Never claim an absent bin still has a selection.
  const highlighted = hover != null && b.histogram[hover] > 0 ? hover : null;
  return (
    <Panel title={`${numbered ? "2. " : ""}${c("distribution")}`} className="breadth-panel h-full"
      right={<><span className="font-mono text-ui-xs text-neon-pewter" title={c("altsVsBtcHint")}>{c("altsVsBtc")} <Signed value={b.altMinusBtc == null ? null : Number(b.altMinusBtc.toFixed(2))} suffix={c("pp")}/></span>{action}</>}>
      <div className={breadthCss.coverage} data-breadth-coverage="">
        <strong>{c("breadthKnown",{n:b.total,m:b.universe})}</strong>
        {b.universe>b.total && <span className={breadthCss.key}><i aria-hidden="true" className={breadthCss.swatch}/>{c("breadthUnreported",{n:b.universe-b.total})}</span>}
        {b.total>0 && <span className={breadthCss.method}>{c("breadthFlatRule",{v:BREADTH_FLAT_PCT})}</span>}
      </div>
      {b.total===0 ? <p className={breadthCss.empty}>{c("breadthUnknown")}</p> : <>
      <div className={breadthCss.counts}>
        <span>{c("rising")}<b>{b.up}</b></span>
        <span>{c("flat")}<b>{b.flat}</b></span>
        <span>{c("falling")}<b>{b.down}</b></span>
        <BreadthScale b={b} c={c}/>
      </div>
      <div className="breadth-hist" onMouseLeave={() => setHover(null)} onBlur={() => setHover(null)}>
        {b.histogram.map((n, i) => {
          const {tick, range} = breadthBucketLabels(i);
          const description = `${range} · ${c("distributionHint",{n})}`;
          const content = <><div>
            {n>0 && <i className={BREADTH_EDGES[i] < 0 ? "negative" : ""} style={{height: `${(n / max) * 100}%`}}><span>{n}</span></i>}
          </div><span>{tick}</span></>;
          return onSelect ? <button type="button" key={i} className="breadth-bin" disabled={!n}
            onFocus={() => setHover(i)} onMouseEnter={() => setHover(i)}
            onClick={() => onSelect({label:c("sel.bucket",{r:range}),symbols:bucket(i).map(r => r.symbol)})}
            aria-label={n ? `${description} · ${c("openSelection")}` : description}>{content}</button>
            : <div key={i} className="breadth-bin" role="img" aria-label={description}
                onMouseEnter={()=>setHover(i)}>{content}</div>;
        })}

      </div>
      <div className="major-foot">
        {highlighted == null ? <span>{c("col24h")} · %{onSelect && <> &nbsp;/&nbsp; {c("openSelection")} ↗</>}</span> :
          <><span>{breadthBucketLabels(highlighted).range} · {c("distributionHint",{n:b.histogram[highlighted]})}</span>
            <span className="truncate">{bucket(highlighted).sort((a,b)=>(b.oi ?? 0) - (a.oi ?? 0)).slice(0,4).map(r=>shortSymbol(r.symbol)).join(" · ")}</span></>}
      </div>
      </>}
    </Panel>
  );
}

const QUADS: { id: Quadrant; tone: string }[] = [
  { id: "longsIn", tone: "text-bull" },
  { id: "shortsOut", tone: "text-bull" },
  { id: "shortsIn", tone: "text-bear" },
  { id: "longsOut", tone: "text-bear" },
];

export function Positioning({ rows, derivs, c, onSelect }: { rows: MarketRow[]; derivs: Record<string, MarketDerivs>; c: MarketCopy; onSelect?: OnSelect }) {
  const [focus, setFocus] = useState<string | null>(null);
  const [scale, setScale] = useState<"focus" | "full">("focus");
  const pts=positioningPoints(rows,derivs), flat=pts.filter(p=>p.q===null).length;
  const lim = (values: number[]) => {
    const sorted = values.map(Math.abs).sort((a,b)=>a-b);
    const value = sorted[Math.max(0, Math.ceil(sorted.length * (scale === "full" ? 1 : .95)) - 1)] ?? 0;
    return Math.max(2, Math.ceil(value / 2) * 2);
  };
  const xMax = lim(pts.map(p=>p.chg));
  const yMax = lim(pts.map(p=>p.oi));
  const W = 590;
  const Hh = 302;
  const sx = (v: number) => W / 2 + (Math.max(-xMax, Math.min(xMax, v)) / xMax) * (W / 2 - 52);
  const sy = (v: number) => Hh / 2 - (Math.max(-yMax, Math.min(yMax, v)) / yMax) * (Hh / 2 - 32);
  const current = pts.find(p => p.symbol === focus) ?? pts[0];
  const maxSize = Math.max(1, ...pts.map((p) => p.size??0));
  // Name the largest coins only where the label has room: no label sits on another.
  const labeled = new Set<string>();
  const boxes: { x: number; y: number }[] = [];
  for (const p of [...pts].sort((a,b)=>(b.size??0)-(a.size??0))) {
    if ((p.size??0) / maxSize <= 0.12 || labeled.size >= 8) break;
    const x = sx(p.chg);
    const y = sy(p.oi) - 9;
    if (boxes.some((b) => Math.abs(b.x - x) < 52 && Math.abs(b.y - y) < 17)) continue;
    boxes.push({ x, y });
    labeled.add(p.symbol);
  }
  const fill: Record<Quadrant,string> = {longsIn:"#4c9bff", shortsOut:"#48d5c5", shortsIn:"#ff657a", longsOut:"#ff995d"};
  const hue=(q:Quadrant|null)=>q?fill[q]:"#94a3b8";
  const lists = QUADS.map(({ id, tone }) => ({
    id,
    tone,
    items: pts.filter((p) => p.q === id).sort((a, b) => Math.abs(b.oi) * Math.abs(b.chg) - Math.abs(a.oi) * Math.abs(a.chg)),
  }));

  return (
    <Panel title={`3. ${c("positioning")}`} hint={c("positioningHint", { n:pts.length,m:rows.length,flat })} className="position-panel h-full"
      right={<Segmented size="sm" label={c("positioning")} value={scale} onChange={setScale}
        items={[{id:"focus",label:"P95"}, {id:"full",label:c("full")}]}/>}
      footer={<>{c("sizeLegend")} · {scale === "focus" && <span>{c("limitLegend")} · </span>}{c("regimeCaveat")}</>}>
      <div className="position-plane" data-positioning-observed={pts.length} data-positioning-universe={rows.length} data-positioning-flat={flat}>
        <div className="position-cloud">
          {current ? <>
            <div className="position-readout">
              <span style={{color:hue(current.q)}}>{current.symbol} ↗</span>
              <span>{c("colPrice")} <Signed value={current.chg}/></span>
              <span>OI <Signed value={current.oi}/></span><span>{fmtUsd(current.size)}</span>
            </div>
            <svg viewBox={`0 0 ${W} ${Hh}`} width="100%" role="group" aria-label={c("positioning")}>
              {[-1,-.5,0,.5,1].map(t => <g key={t}>
                <path d={`M${sx(t*xMax)} ${sy(yMax)}V${sy(-yMax)} M${sx(-xMax)} ${sy(t*yMax)}H${sx(xMax)}`} stroke={t === 0 ? "#3c4d6b" : "#192435"} fill="none"/>
                <text x={sx(t*xMax)} y={Hh - 10} textAnchor="middle">{t ? signed(t*xMax,0) : c("colPrice")}</text>
                <text x={sx(-xMax) - 11} y={sy(t*yMax)+4} textAnchor="end">{t ? signed(t*yMax,0) : "OI"}</text>
              </g>)}
              {pts.map(p => {
                const active = current.symbol === p.symbol;
                const clipped = Math.abs(p.chg)>xMax || Math.abs(p.oi)>yMax;
                const radius = 3.5 + 9 * Math.sqrt((p.size??0) / maxSize);
                const hover = () => setFocus(p.symbol);
                return <a key={p.symbol} href={`/market/${encodeURIComponent(p.symbol)}`}
                  onMouseEnter={hover} onFocus={hover} aria-label={`${p.symbol}, ${signed(p.chg)}, OI ${signed(p.oi)}`}>
                  <circle cx={sx(p.chg)} cy={sy(p.oi)} r={radius}
                    fill={clipped ? "#060a11" : hue(p.q)} fillOpacity={active || clipped ? 1 : .72}
                    stroke={clipped ? hue(p.q) : "#07101b"} strokeWidth={clipped ? 1.7 : .9}/>
                  {labeled.has(p.symbol) &&
                    <text className="dot-label" x={sx(p.chg)} y={sy(p.oi) - radius - 4} textAnchor="middle">{shortSymbol(p.symbol)}</text>}
                </a>;
              })}
              <circle cx={sx(current.chg)} cy={sy(current.oi)} r={7 + 9 * Math.sqrt((current.size??0) / maxSize)}
                stroke="#e8f4ff" strokeWidth="1" fill="none" pointerEvents="none"/>
            </svg>
          </> : <p className="m-auto p-5 text-neon-pewter">{c("noData")}</p>}
        </div>
        <div className="position-lists">
          {lists.map((l) => (
            <div key={l.id} className="position-group">
              <div className="flex items-baseline justify-between gap-1">
                <button
                  type="button"
                  disabled={!l.items.length || !onSelect}
                  onClick={() => onSelect?.({ label: c(`q.${l.id}` as MarketCopyKey), symbols: l.items.map((p) => p.symbol) })}
                  title={c("openSelection")}
                  className="truncate font-mono text-ui-xs uppercase tracking-wide hover:underline disabled:no-underline" style={{color:fill[l.id]}}
                >
                  {c(`q.${l.id}` as MarketCopyKey)} →
                </button>
                <span className="font-mono text-ui-xs text-neon-pewter">{l.items.length}</span>
              </div>
              <div className="font-mono text-ui-xs text-neon-pewter">{c(`q.${l.id}Hint` as MarketCopyKey)}</div>
              <ul className="mt-1 min-h-[5.2rem] space-y-0.5">
                {l.items.slice(0, 5).map((p) => (
                  <li key={p.symbol} onMouseEnter={() => setFocus(p.symbol)} onFocus={() => setFocus(p.symbol)} data-lit={current?.symbol === p.symbol} className="flex items-center justify-between gap-1 font-mono text-ui-xs">
                    <span className="truncate text-whiteout hover:text-accent">{shortSymbol(p.symbol)}</span>
                    <span className="flex gap-1.5 tabular-nums">
                      <Signed value={p.chg} digits={1} />
                      <span className="text-neon-pewter">OI</span>
                      <Signed value={p.oi} digits={1} />
                    </span>
                  </li>
                ))}
                {!l.items.length && <li className="group-empty">{c("none")}</li>}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

export function FundingExtremes({ rows, c, onSelect }: { rows: MarketRow[]; c: MarketCopy; onSelect?: OnSelect }) {
  const liquid = rows.filter((r) => r.funding != null && (r.oi ?? 0) >= 2e6);
  const sorted = [...liquid].sort((a, b) => (b.funding ?? 0) - (a.funding ?? 0));
  const top = sorted.filter(r => r.funding! > 0).slice(0, 7);
  const bottom = sorted.slice(-7).reverse().filter((r) => (r.funding ?? 0) < 0);
  const max = Math.max(1e-6, ...liquid.map((r) => Math.abs(r.funding ?? 0)));
  const Row = ({ r }: { r: MarketRow }) => (
    <li className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_56px] items-center gap-3 font-mono text-ui-xs">
      <span className="flex min-w-0 items-center gap-1.5 text-whiteout hover:text-accent">
        <span className="truncate">{shortSymbol(r.symbol)}</span>
        <Signed value={r.chg24} digits={1} className="text-ui-xs" />
      </span>
      <span className="relative h-1.5 rounded-full bg-white/[0.05]">
        <span className={`absolute inset-y-0 left-0 rounded-full ${(r.funding ?? 0) >= 0 ? "bg-bull/70" : "bg-bear/70"}`} style={{ width: `${(Math.abs(r.funding ?? 0) / max) * 100}%` }} />
      </span>
      <span className={`text-right tabular-nums ${toneClass(r.funding)}`}>{signed(fundingApr(r.funding), 0)}</span>
    </li>
  );
  return (
    <Panel title={`2. ${c("fundingExtremes")}`} hint={c("fundingExtremesHint")} className="funding-rank h-full">
      <div className="grid flex-1 gap-x-8 gap-y-3 p-3 lg:grid-cols-2">
        <div>
          <button
            type="button"
            disabled={!onSelect || !top.length}
            onClick={() => onSelect?.({ label: c("sel.crowdedLongs"), symbols: top.map((r) => r.symbol) })}
            title={c("openSelection")}
            className="mb-1 font-mono text-ui-xs uppercase tracking-wide text-bull hover:underline"
          >
            {c("crowdedLongs")} →
          </button>
          <ul className="min-h-[8.2rem] space-y-1">{top.length ? top.map((r) => <Row key={r.symbol} r={r} />) : <li className="group-empty">{c("none")}</li>}</ul>
        </div>
        <div>
          <button
            type="button"
            disabled={!onSelect || !bottom.length}
            onClick={() => onSelect?.({ label: c("sel.crowdedShorts"), symbols: bottom.map((r) => r.symbol) })}
            title={c("openSelection")}
            className="mb-1 font-mono text-ui-xs uppercase tracking-wide text-bear hover:underline"
          >
            {c("crowdedShorts")} →
          </button>
          <ul className="min-h-[8.2rem] space-y-1">{bottom.length ? bottom.map((r) => <Row key={r.symbol} r={r} />) : <li className="group-empty">{c("none")}</li>}</ul>
        </div>
      </div>
    </Panel>
  );
}
