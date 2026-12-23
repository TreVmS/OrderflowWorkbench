"use client";

import { useId } from "react";
import type { HlHistoryRow } from "@/lib/hyperliquid/types";
import { trackedAxisTime } from "@/lib/hyperliquid/trackedFlow";
import styles from "./Whales.module.css";

/** One stroke per returned poll. Do not use the line's gap sentinels as polls,
 * or infer liquidation price coverage from the existence of a snapshot. */
export default function PollTimeline({ history, ru, range, day, step }: {
  history: HlHistoryRow[];
  ru: boolean;
  range: string;
  day?: { observed: number; expected: number; partial: boolean };
  step: number;
}) {
  const id = "poll" + useId().replace(/[^a-z0-9]/ig,"");
  const stamps = history.flatMap(r => r[0] != null && Number.isFinite(r[0]) ? [r[0]*1000] : []);
  if (!stamps.length) return null;
  const first=stamps[0],last=stamps[stamps.length-1];
  const W=1280;
  const x = (t:number) => W*(t-first)/(last-first+step);
  const color="#5f9eff";
  const fmt=(t:number)=>trackedAxisTime(t,true,ru);
  return <div className={styles.polls}>
    <div>
      <span>{ru?"Получено снимков":"Snapshots received"} <b>{stamps.length}</b> · {range}</span>
      {range==="24h" && <span data-partial={!day || day.partial}>
        {ru?"Интервалы с Δ позиции · 5 мин":"Intervals with position Δ · 5m"}
        {day ? <><b>{day.observed}/{day.expected}</b>{day.partial && (ru?" · частично":" · partial")}</> :
          <b>{ru?"нет свежей оценки":"no current estimate"}</b>}
      </span>}
    </div>
    <div className={styles.pollBar}>
      <span>{fmt(first)}</span>
      <svg viewBox={"0 0 "+W+" 12"} preserveAspectRatio="none" role="img"
        aria-label={ru?"Синие отметки показывают полученные снимки. Штриховка указывает на пропуски.":
          "Blue marks show received snapshots. Hatching shows gaps."}>
        <defs><pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(33)">
          <rect width="8" height="8" fill="#674422"/><rect width="3" height="8" fill="#ffc079"/>
        </pattern></defs>
        <rect width={W} height="12" fill={"url(#"+id+")"}/>
        <path d={stamps.map(t=>"M"+x(t).toFixed(3)+" 6H"+x(t+step).toFixed(3)).join("")}
          fill="none" stroke={color} strokeWidth={12}/>
      </svg>
      <span>{fmt(last)} UTC</span>
    </div>
    <small>{ru ? "Синий — получен снимок. Штриховка — пропуск между снимками." :
      "Blue marks a snapshot. Hatching marks a gap between snapshots."}</small>
  </div>;
}
