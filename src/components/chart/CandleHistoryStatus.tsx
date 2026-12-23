import { useMemo } from "react";
import type { Bar } from "@/lib/api/types";
import { timeframeMs } from "@/lib/chart/liveCandles";

type Sample = Pick<Bar, "ts_open" | "close" | "coverage">;
/** Count only the returned span, never a period before listing, after the last row, or across venues. */
export function candleHistorySummary(bars: readonly Sample[], tf: string) {
  const step = timeframeMs(tf);
  const slots = new Map<number, Sample>();
  for (const bar of bars) { const at = Date.parse(bar.ts_open); if (Number.isFinite(at)) slots.set(at,bar); }
  let missing=0,incomplete=0, observed = 0, unknown = 0, previous: number | null = null;
  let forming: Sample['coverage'];
  // Pages are normally sorted; sort the per-slot keys so out-of-order revisions do not create gaps.
  for (const at of [...slots.keys()].sort((a,b)=>a-b)) {
    const bar = slots.get(at)!;
    if (previous !== null && step && (at - previous) % step === 0) missing += Math.max(0, (at-previous)/step - 1);
    previous = at;
    const state = bar.coverage?.state;
    if (state === "partial" || state === "invalid" || bar.close === null || !Number.isFinite(bar.close)) incomplete++;
    else {observed++; if (state === "unreported" || !state || bar.coverage?.actualBaseBars == null || bar.coverage.expectedBaseBars == null) unknown++;}
    forming = state === "forming" ? bar.coverage : undefined;
  }
  return { gaps:missing+incomplete, missing, incomplete, observed, unknown, forming };
}

type Props = { bars: readonly Sample[]; tf: string; venue: string; ru: boolean; loading: boolean; error: boolean };
export default function CandleHistoryStatus({bars,tf,venue,ru,loading,error}:Props) {
  const {gaps,missing,incomplete,observed,unknown,forming} = useMemo(()=>candleHistorySummary(bars,tf),[bars,tf]);
  const name = venue.toUpperCase();
  const hasData = bars.length > 0;
  let text: string;
  if (error) text = ru ? `${tf}: история недоступна` : `${tf} history unavailable`;
  else if (loading && !hasData) text = ru ? `загрузка ${tf}` : `loading ${tf}`;
  else if (!hasData) text = ru ? `нет истории ${tf} в ответе` : `no ${tf} history returned`;
  else {
    const parts: string[] = [];
    if (forming) {
      const count = forming.actualBaseBars !== null && forming.expectedBaseBars !== null ? ` ${forming.actualBaseBars}/${forming.expectedBaseBars}` : "";
      parts.push((ru ? "формируется" : "forming") + count);
    }
    if (gaps) parts.push(ru ? `пропуски: ${gaps}` : `${gaps} gap${gaps===1?"":"s"}`);
    if(tf==="1d" && gaps) parts.push(ru ? "нет строк "+missing+" · неполных "+incomplete : missing+" absent · "+incomplete+" incomplete");
    if (!parts.length) parts.push(ru ? "свечи площадки" : "venue candles");
    text = parts.join(" · ");
  }
  const detail = ru
    ? `${name} · ${tf}. Только история этой площадки; другой интервал или биржа не подставляются. Наблюдений: ${observed}. Пропусков внутри полученного диапазона: ${gaps}. Без сведений о полноте: ${unknown}.`
    : `${name} · ${tf}. Only the selected venue's history; no other interval or venue substituted. Observed: ${observed}. Missing slots inside the returned span: ${gaps}. Absent rows ${missing}. Incomplete or invalid ${incomplete}. Base count unreported: ${unknown}.`;
  const color = error ? "text-red-300" : !hasData ? "text-neon-pewter" : gaps || forming ? "text-amber-200" : "text-[#b8c7e4]";
  return <span data-testid="candle-coverage" className={`shrink-0 ${color}`} title={detail} aria-label={`${name}: ${text}. ${detail}`}>{name} · {text}</span>;
}
