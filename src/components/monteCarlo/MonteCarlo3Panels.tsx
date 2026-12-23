"use client";
import { Panel } from "@/components/ui/AnalysisPanel";
import type { McAnalog, McDirection, McLiquidations } from "@/lib/monteCarlo";

const usd = (v: number) => new Intl.NumberFormat("en", { notation: "compact", style: "currency", currency: "USD", maximumFractionDigits: 1 }).format(v);
const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
const date = (ms: number, ru: boolean) => new Date(ms).toLocaleDateString(ru ? "ru" : "en", { year: "numeric", month: "short" });
const HORIZON: Record<string, string> = { "12": "1h", "48": "4h", "288": "24h", "864": "72h" };

function Cell({ label, value, tone = "text-whiteout", sub }: { label: string; value: string; tone?: string; sub?: string }) {
  return <div className="bg-[#050608] px-3 py-2"><div className="text-ui-xs text-neon-ash">{label}</div><div className={`mt-0.5 font-mono text-[13px] tabular-nums ${tone}`}>{value}</div>{sub && <div className="font-mono text-ui-xs tabular-nums text-neon-ash">{sub}</div>}</div>;
}

/** MC 3.0: expected liquidations over the horizon (Liq Map + background rate), shown only when the API sends the block. */
export function McLiquidationsPanel({ liq, ru }: { liq: McLiquidations; ru: boolean }) {
  if (!liq.available) {
    return <Panel className="shrink-0" title={ru ? "Ликвидации на горизонте" : "Liquidations ahead"}>
      <p className="px-3 py-2.5 text-ui-xs text-neon-ash">{ru ? "Нет прогноза ликвидаций для этого инструмента" : "No liquidation forecast for this symbol"}{liq.reason ? `: ${liq.reason}` : ""}.</p>
    </Panel>;
  }
  const h = `${liq.horizonHours}${ru ? " ч" : "h"}`;
  return <Panel className="shrink-0" title={ru ? "Ликвидации на горизонте" : "Liquidations ahead"} sub={ru ? `прогноз на ${h}, USD` : `forecast over ${h}, USD`}>
    <div className="grid grid-cols-2 gap-px bg-graphite-light/40">
      <Cell label={ru ? `Всего за ${h}, медиана` : `Total over ${h}, median`} value={usd(liq.totalUsd.p50)} sub={`P5–P95 ${usd(liq.totalUsd.p05)}–${usd(liq.totalUsd.p95)}`} />
      <Cell label={ru ? "Событий, медиана" : "Events, median"} value={Math.round(liq.events.p50).toLocaleString("en")} sub={`P5–P95 ${Math.round(liq.events.p05).toLocaleString("en")}–${Math.round(liq.events.p95).toLocaleString("en")}`} />
      <Cell label={ru ? "Лонги с карты" : "Longs from the map"} tone="text-rose-300" value={usd(liq.mapLongUsd.p50)} sub={`P95 ${usd(liq.mapLongUsd.p95)}`} />
      <Cell label={ru ? "Шорты с карты" : "Shorts from the map"} tone="text-sky-300" value={usd(liq.mapShortUsd.p50)} sub={`P95 ${usd(liq.mapShortUsd.p95)}`} />
      <Cell label={ru ? "Каскад лонгов" : "Long cascade"} tone="text-rose-300" value={pct(liq.pLongCascade)} />
      <Cell label={ru ? "Каскад шортов" : "Short cascade"} tone="text-sky-300" value={pct(liq.pShortCascade)} />
      <Cell label={ru ? "Следующий час" : "Next hour"} value={usd(liq.forecastNextHourUsd)} sub={`${ru ? "прошлый час" : "last hour"} ${usd(liq.last1hUsd)}`} />
      <Cell label={ru ? "Фон за горизонт" : "Background"} value={usd(liq.backgroundUsd)} sub={`${ru ? "за 24 ч было" : "last 24h"} ${usd(liq.last24hUsd)}`} />
    </div>
    <div className="px-3 pt-2">
      <div className="flex h-2 overflow-hidden rounded bg-white/[.06]" aria-hidden><span className="bg-rose-300/80" style={{ width: `${liq.longShare * 100}%` }} /><span className="flex-1 bg-sky-300/80" /></div>
      <div className="mt-1 flex justify-between font-mono text-ui-xs"><span className="text-rose-300">{ru ? "лонги" : "longs"} {pct(liq.longShare)}</span><span className="text-sky-300">{pct(1 - liq.longShare)} {ru ? "шорты" : "shorts"}</span></div>
    </div>
    <p className="px-3 py-2 text-ui-xs leading-relaxed text-neon-ash">{ru
      ? `Траектории Monte Carlo проходят через уровни карты ликвидаций (${new Date(liq.mapTs).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" })}); при пересечении закрывается около ${pct(liq.realisationRatio)} оценки. Каскад: вероятность, что ликвидации стороны с карты превысят 3 часа фона. В пределах ±2% сейчас: лонги ${usd(liq.longNear2pctUsd)}, шорты ${usd(liq.shortNear2pctUsd)}.`
      : `Monte Carlo paths are run through the liquidation map levels (${new Date(liq.mapTs).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" })}); about ${pct(liq.realisationRatio)} of a crossed estimate closes. Cascade: probability that one side's map liquidations exceed 3 hours of background. Within ±2% now: longs ${usd(liq.longNear2pctUsd)}, shorts ${usd(liq.shortNear2pctUsd)}.`}</p>
  </Panel>;
}

/** MC 3.0: the state-analog engine, its direction read and its own out-of-sample test vs MC 1.1. */
export function McAnalogPanel({ analog, direction, ru }: { analog: McAnalog; direction?: McDirection; ru: boolean }) {
  const tests = Object.entries(analog.test ?? {}).sort(([a], [b]) => Number(a) - Number(b));
  const state = analog.state;
  return <Panel className="shrink-0" title={ru ? "Похожие состояния (MC 3.0)" : "Similar states (MC 3.0)"} sub={`${analog.neighbours} ${ru ? "соседей из" : "neighbours of"} ${analog.library.toLocaleString("en")} · ${date(analog.libraryFrom, ru)}–${date(analog.libraryTo, ru)}`}>
    {direction && <div className="grid grid-cols-2 gap-px bg-graphite-light/40">
      <Cell label={ru ? "Вверх / вниз" : "Up / down"} value={`${pct(direction.probabilityUp)} / ${pct(direction.probabilityDown)}`} />
      <Cell label={ru ? "Медианная доходность" : "Median return"} value={pct(Math.expm1(direction.medianLogReturn), 2)} sub={`${ru ? "средняя" : "mean"} ${pct(Math.expm1(direction.expectedLogReturn), 2)}`} />
    </div>}
    {state && <p className="px-3 pt-2 font-mono text-ui-xs text-neon-ash">{ru ? "Сейчас" : "Now"}: vol z {state.vol_z?.toFixed(2) ?? "—"} · OI 1h {state.oi_1h != null ? pct(state.oi_1h, 2) : "—"} · OI 24h {state.oi_24h != null ? pct(state.oi_24h, 2) : "—"} · funding {state.funding != null ? pct(state.funding, 4) : "—"}</p>}
    {tests.length > 0 && <table className="mx-3 mt-2 w-[calc(100%-1.5rem)] font-mono text-ui-xs tabular-nums">
      <thead><tr className="text-left text-neon-ash"><th className="font-normal">{ru ? "горизонт" : "horizon"}</th><th className="font-normal">{ru ? "CRPS к MC 1.1" : "CRPS vs 1.1"}</th><th className="font-normal">{ru ? "покрытие 90%" : "90% cover"}</th><th className="font-normal">n</th></tr></thead>
      <tbody>{tests.map(([k, t]) => <tr key={k} className="text-cloud"><td>{HORIZON[k] ?? `${k}×5m`}</td><td className={t.crps_ratio < 1 ? "text-emerald-300" : ""}>{t.crps_ratio.toFixed(3)}{t.crps_ci90 && <span className="text-neon-ash"> ({t.crps_ci90[0].toFixed(3)}–{t.crps_ci90[1].toFixed(3)})</span>}</td><td>{t.cov90 != null ? pct(t.cov90) : "—"}{t.cov90_base != null && <span className="text-neon-ash"> / {pct(t.cov90_base)}</span>}</td><td>{t.n}</td></tr>)}</tbody>
    </table>}
    <p className="px-3 py-2 text-ui-xs leading-relaxed text-neon-ash">{ru
      ? "Траектории берутся из похожих прошлых состояний рынка (цена, объём, OI, funding), поиск обновляется каждый час. CRPS ниже 1 значит точнее MC 1.1 на отложенных днях. Это вероятности, а не сигнал."
      : "Paths are drawn from similar past market states (price, volume, OI, funding), re-searched every hour. CRPS below 1 means sharper than MC 1.1 on held-out days. These are odds, not a signal."}</p>
  </Panel>;
}
