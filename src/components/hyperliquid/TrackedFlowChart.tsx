"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flowUsd, ordinate, segments, trackedAxisTime, type DollarScale, type FlowData, type FlowSample } from "@/lib/hyperliquid/trackedFlow";
import { niceTicks } from "@/lib/options/format";
import css from "./Whales.module.css";

const colors = { cumulative: "#9ad0ff", long: "#739aff", short: "#ff9caf", positive: "#63baff", negative: "#ff8f9e" };
const sides = ["long", "short"] as const;
const H = 176, top = 12, bottom = 151, inset = 63;
type Props = {
  data: FlowData; ru: boolean; withDay: boolean; reported: number;
  changes: [number, number][]; step: number;
};

function nearest(rows: FlowSample[], time: number) {
  let l = 0, r = rows.length - 1;
  while (l < r) {
    const m = (l + r) >> 1;
    if (rows[m].time < time) l = m + 1;
    else r = m;
  }
  return l > 0 && time - rows[l - 1].time <= rows[l].time - time ? l - 1 : l;
}

/** A diverging visual scale for the supplied changes. Values stay in USD. */
function changeAxis(changes: Props["changes"]): DollarScale {
  if (!changes.length) return {kind:"absent", lo:0, hi:0, ticks:[]};
  let lo = 0, hi = 0;
  for (const [,value] of changes) { lo = Math.min(lo, value); hi = Math.max(hi, value); }
  return {kind: hi === lo ? "zero" : "range", lo, hi, ticks:niceTicks(lo, hi, 4)};
}

export default function TrackedFlowChart({data, ru, withDay, reported, changes, step}: Props) {
  const hatch = "flowMissing" + useId().replace(/[^a-z0-9]/ig,"");
  const {rows, left, right, gapAt} = data;
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<"interval" | "total" | null>(null);
  const canCompare = changes.length > 0 && changes.length === data.flowCount;
  const perInterval = canCompare && (mode === "interval" || (!mode && gapAt !== null));
  const changeAt = useMemo(() => new Map(changes), [changes]);
  const scale = useMemo(() => perInterval ? changeAxis(changes) : left, [perInterval, changes, left]);
  const groups = useMemo(() => ({
    cumulative: segments(rows,"cumulative"), long: segments(rows,"long"), short: segments(rows,"short"),
  }), [rows]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => setWidth(Math.round(entries[0]?.contentRect.width ?? 0)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = rows.length, first = rows[0]?.time ?? 0, last = rows.at(-1)?.time ?? 0;
  const hasRisk = right.kind !== "absent";
  const end = width - (hasRisk ? inset : 16), plotWidth = Math.max(1, end - inset);
  const X = (x: number) => inset + (first === last ? .5 : (x-first)/(last-first)) * plotWidth;
  const Y = (v: number, risk = false) => ordinate(v, risk ? right : scale, top, bottom, risk);
  const lineKeys: ("long" | "short" | "cumulative")[] = perInterval ? [] : ["cumulative"];
  if (hasRisk) lineKeys.push(...sides);
  const names = {
    cumulative: ru ? "Накопленное Δ" : "Cumulative Δ",
    long: ru ? "Риск лонгов ≤3%" : "Longs at risk ≤3%",
    short: ru ? "Риск шортов ≤3%" : "Shorts at risk ≤3%",
  };
  const interval = step === 300000 ? (ru ? "5 мин" : "5m") : (ru ? "1 ч" : "1h");
  const middle = rows[Math.floor(n/2)]?.time;
  const room = withDay ? 155 : 76;
  const ticks = n < 2 ? (n ? [first] : []) : [
    first, ...(n > 2 && X(middle)-inset > room && end-X(middle) > room ? [middle] : []), last
  ];
  const active = selected === null ? undefined : rows[selected];
  const focus = active ?? rows.at(-1);
  const change = focus ? changeAt.get(focus.time) ?? null : null;
  const lastKnown = rows.findLast(v => v.cumulative !== null)?.cumulative;
  const stopped = gapAt !== null && rows.at(-1)?.cumulative == null;
  const gapX = gapAt === null ? end : X(gapAt);
  const empty = scale.kind === "absent" && !hasRisk;
  const clear = () => setSelected(null);
  const stamp = (t: number) => trackedAxisTime(t, true, ru) + " UTC";
  const barWidth = Math.min(10, Math.max(.62, plotWidth * step / Math.max(step,last-first) * .82));
  const deltaColor = (v: number) => v === 0 ? "#becce4" : v < 0 ? colors.negative : colors.positive;
  const heading = ru ? "Как меняется позиция?" : "When does exposure shift?";
  return <section aria-label={heading} data-tracked-flow className="min-w-0">
    <div className={css.flowHeading}>
      <h4>{heading}</h4>
      {canCompare && <div role="group" aria-label={ru ? "Вид изменения позиции" : "Position change view"}>
        <button type="button" aria-pressed={perInterval} onClick={()=>setMode("interval")}>{interval}</button>
        <button type="button" aria-pressed={!perInterval} onClick={()=>setMode("total")}>{ru ? "Накопл." : "Cumulative"}</button>
      </div>}
    </div>
    <div className={css.flowUnits}>
      <span>{perInterval ? (ru ? "Δ за интервал" : "Interval Δ") : names.cumulative} · USD</span>
      {hasRisk && <span>{ru ? "Под риском · USD" : "At risk · USD"}</span>}
    </div>
    <div ref={ref} role="group" tabIndex={n ? 0 : undefined} className={css.flowPlot}
      aria-label={ru ? "Стрелки переключают время. Шкалы в USD." : "Use arrow keys to inspect times. Scales in USD."}
      onPointerMove={e => {
        if (!n) return;
        const f = Math.max(0, Math.min(1, (e.clientX-e.currentTarget.getBoundingClientRect().left-inset)/plotWidth));
        const time = first + f * (last-first);
        const i = nearest(rows, time);
        // A single separator may stand for several consecutive missing intervals.
        setSelected(i > 0 && rows[i].time-time > step/2 ? i-1 : i);
      }}
      onPointerLeave={clear} onBlur={clear}
      onKeyDown={e => {
        if (!n) return;
        if (e.key === "Escape") { clear(); return; }
        const i = e.key === "Home" ? 0 : e.key === "End" ? n - 1 :
          e.key === "ArrowRight" ? Math.min(n-1,(selected ?? -1)+1) :
          e.key === "ArrowLeft" ? Math.max(0,(selected ?? n)-1) : null;
        if (i !== null) { e.preventDefault(); setSelected(i); }
      }}>
      {empty && <div role="status" className={css.noFlow}>
        {ru ? "Нет наблюдений для этого ряда." : "No observations for this series."}
      </div>}
      {!empty && end > inset + 10 && <svg aria-hidden="true" width={width} height={H}>
        <defs>
          <pattern id={hatch} patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(37)">
            <rect width="8" height="8" fill="#12121a"/><rect width="1" height="8" fill="#352f2a"/>
          </pattern>
        </defs>
        {!perInterval && stopped && end > gapX && <g>
          <rect x={gapX} y={top} width={end-gapX} height={bottom-top} fill={"url(#"+hatch+")"} opacity={hasRisk ? .45 : .9}/>
          <line x1={gapX} x2={gapX} y1={top} y2={bottom} stroke="#edb36e" strokeDasharray="3 4"/>
          {end-gapX > 138 && !hasRisk && <g textAnchor="middle">
            <text x={(end+gapX)/2} y={74} fill="#f1c188">{ru ? "Итог неизвестен" : "Total unavailable"}</text>
            <text x={(end+gapX)/2} y={92} fill="#b1c2d8">{stamp(gapAt!)}</text>
          </g>}
        </g>}
        {scale.ticks.map(v => <g key={"l"+v}>
          <line x1={inset} x2={end} y1={Y(v)} y2={Y(v)} stroke={v===0 ? "#556882" : "#202a38"} strokeOpacity={v===0 ? .95 : .62}/>
          <text data-axis="flow" x={inset-5} y={Y(v)} textAnchor="end" dominantBaseline="middle" fill="#b2bfd0">{flowUsd(v,true)}</text>
        </g>)}
        {right.ticks.map(v => <text key={"r"+v} data-axis="risk" x={end+5} y={Y(v,true)}
          dominantBaseline="middle" fill="#bfccdb">{flowUsd(v)}</text>)}
        {perInterval && <g data-flow-series="interval">
          {changes.map(([t,v]) => v === 0 ?
            <circle key={t} cx={X(t)} cy={Y(v)} r={.85} fill={deltaColor(v)}/> :
            <line key={t} x1={X(t)} x2={X(t)} y1={Y(0)} y2={Y(v)} strokeWidth={barWidth} stroke={deltaColor(v)}/>)}
        </g>}
        {lineKeys.map(k => <g key={k} data-flow-series={k}>
          {groups[k].map((g,i) => {
            const risk = k !== "cumulative";
            const d = g.map(([t,v],j) => (j ? "L" : "M")+X(t).toFixed(2)+","+Y(v,risk).toFixed(2)).join("");
            if (g.length === 1) return <circle key={i} cx={X(g[0][0])} cy={Y(g[0][1],risk)} r={2.5} fill={colors[k]}/>;
            return <g key={i}>
              {!risk && <path d={d+"L"+X(g[g.length-1][0])+","+Y(0)+"L"+X(g[0][0])+","+Y(0)+"Z"} fill={colors[k]} opacity=".09"/>}
              <path data-observed-segment d={d} fill="none" stroke={colors[k]} strokeWidth={risk ? 1.5 : 1.8}
                strokeDasharray={k==="short" ? "5 4" : undefined} strokeLinejoin="round"/>
            </g>;
          })}
        </g>)}
        {ticks.map((t,i) => <text key={t} x={X(t)} y={H-5}
          textAnchor={ticks.length===1 ? "middle" : i===0 ? "start" : i===ticks.length-1 ? "end" : "middle"} fill="#a9b8ca">
          {withDay && plotWidth < 195 ? new Date(t).toISOString().slice(5,10) : trackedAxisTime(t,withDay,ru)}
        </text>)}
        {active && <g>
          <line x1={X(active.time)} x2={X(active.time)} y1={top} y2={bottom} stroke="#b3c2d8" strokeDasharray="2 3"/>
          {perInterval && change !== null && <circle cx={X(active.time)} cy={Y(change)} r={3.5} fill={deltaColor(change)} stroke="#030812"/>}
          {lineKeys.map(k => active[k]==null ? null :
            <circle key={k} cx={X(active.time)} cy={Y(active[k],k!=="cumulative")} r={3.2} fill={colors[k]} stroke="#030812"/>)}
        </g>}
      </svg>}
      {active && <div role="status" data-tracked-tooltip className={css.flowTooltip} style={X(active.time)>width/2 ? {left:3} : {right:3}}>
        <time>{stamp(active.time)}</time>
        {perInterval && <div><span>Δ · {interval}</span>
          <b>{change === null ? (ru ? "пропуск" : "missing") : flowUsd(change,true)}</b></div>}
        {lineKeys.map(k => <div key={k}>
          <span style={{color:colors[k]}}>{names[k]}</span><b>{flowUsd(active[k],k==="cumulative")}</b>
        </div>)}
      </div>}
    </div>
    <div className={css.plotLegend}>
      {perInterval && <>
        <span><i style={{borderColor:colors.positive}}/>{ru ? "Рост" : "Increase"}</span>
        <span><i style={{borderColor:colors.negative}}/>{ru ? "Снижение" : "Decrease"}</span>
        {focus && <span>{trackedAxisTime(focus.time,withDay,ru)} <b>{flowUsd(change,true)}</b></span>}
      </>}
      {lineKeys.map(k => <span key={k} title={focus ? stamp(focus.time) : undefined}>
        <i style={{borderColor:colors[k],borderTopStyle:k==="short" ? "dashed" : "solid"}}/>{names[k]} <b>{flowUsd(focus?.[k] ?? null,k==="cumulative")}</b>
      </span>)}
    </div>
    {gapAt !== null && <p data-flow-gap className={css.plotNote}>
      {ru ? "Первый пропуск" : "First missing Δ"} · {stamp(gapAt)}.
      {stopped && (ru ? " Накопительный ряд прерван." : " Cumulative Δ stops here.")}
      {!perInterval && stopped && lastKnown != null && <>{ru ? " До пропуска " : " Before the gap "}{flowUsd(lastKnown,true)}.</>}
    </p>}
    {!hasRisk && <p data-risk-note="absent" className={css.plotNote}>
      {ru ? "В истории нет охвата цен ликвидации. Нулевой риск в пределах 3% не подтверждён." :
        "Historical liquidation price coverage is unknown. Zero risk within 3% cannot be confirmed."}
    </p>}
    {hasRisk && reported > 0 && <p data-risk-coverage className={css.plotNote}>
      {ru ? "Снимки с известным риском · лонги " : "Snapshots with risk data · longs "}{data.longCount}/{reported} · {ru ? "шорты " : "shorts "}{data.shortCount}/{reported}.
      {ru ? " Охват цен ликвидации неизвестен. Непроверенные нули скрыты." : " Liquidation price coverage is unknown. Unverified zeros are hidden."}
    </p>}
  </section>;
}
