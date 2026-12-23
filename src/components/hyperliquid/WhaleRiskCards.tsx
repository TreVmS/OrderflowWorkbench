import { confirmed, risk } from "@/lib/hyperliquid/coverage";
import { px, usdCompact } from "@/lib/hyperliquid/types";
import css from "./Whales.module.css";
import {RiskDistancePlot} from "./RiskDistancePlot";

type Exposure = ReturnType<typeof risk>;
type Reports = ReturnType<typeof confirmed>;
function utc(ms: number) {
  return new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

/** Risk bands describe open positions, not executions. Missing position prices
 * must never turn a valid subtotal from the priced subset into a venue total. */
export function ExposureCard({ side, data, ru, loading = false }: {
  side: "long" | "short"; data: Exposure; ru: boolean; loading?: boolean;
}) {
  const { issue, covered, expected, nearest } = data;
  const full = issue === "covered", usable = full || issue === "partial", sampled = usable && covered > 0;
  const text = (en: string, r: string) => ru ? r : en;
  const title = side === "long" ? text("Longs near liquidation", "Лонги у ликвидации") : text("Shorts near liquidation", "Шорты у ликвидации");
  const status = loading ? text("Loading", "Загрузка") : issue === "stale" ? text("Stale snapshot", "Снимок устарел") :
    issue === "mark" ? text("Mark unavailable", "Нет цены mark") : issue === "missing" ? text("No usable snapshot", "Нет снимка для расчёта") :
    full ? text("Sample complete", "Полная выборка") : text("Partial coverage", "Неполная выборка");
  const summary = !usable ? status : !expected && full ? text("No open positions", "Нет открытых позиций") :
    !sampled ? text("No priced positions", "Нет позиций с ценой") :
    data.tightCount ? (full ? "" : "≥ ") + usdCompact(data.value) :
    full ? text("None within 3%", "В пределах 3% нет") : text("None in priced sample", "В выборке до 3% нет");
  const band = (value: number | null, count: number) => !usable || (!sampled && !full) ? text("Unknown", "Неизвестно") :
    !count && !full ? text("No observed hits", "Не наблюдались") :
    (full ? "" : "≥ ") + usdCompact(value) + text(" · positions: ", " · позиций: ") + count;
  return <article className={css.metricCard} data-hl-risk={side}>
    <header><h3>{title}</h3><span data-state={loading ? "loading" : issue}>{status}</span></header>
    <strong>{summary}</strong>
    <span className={css.metricCaption}>{text("Notional within 3% of mark", "Номинал в пределах 3% от mark")}</span>
    <dl><div><dt>{text("Within 10%", "В пределах 10%")}</dt><dd>{band(data.wide, data.wideCount)}</dd></div>
      <div><dt>{text("Nearest known level", "Ближайший известный уровень")}</dt><dd>{nearest ?
        (nearest.distance * 100).toLocaleString(ru ? "ru" : "en", {maximumFractionDigits:2})+"% · "+px(nearest.price) :
        text("Not available", "Нет данных")}</dd></div></dl>
    {sampled && data.bands && <RiskDistancePlot side={side} bands={data.bands} partial={!full} ru={ru}/>}
    <footer>{usable ? <>
      <span>{text("Priced positions", "Позиции с ценой")} <b>{covered}/{expected}</b></span>
      <span className={css.coverageTrack} aria-hidden="true"><i style={{width: expected ? Math.min(100, 100*covered/expected)+"%" : "0%"}}/></span>
      {!full && text("Unpriced or unobserved positions are not counted.", "Неучтённые позиции не входят в оценку.")}
    </> : text("Requires a recent mark and position snapshot.", "Нужны свежие позиции и цена mark.")}</footer>
  </article>;
}

export function LiquidationReportsCard({ data, ru, loading = false, onInspect }: {
  data: Reports; ru: boolean; loading?: boolean; onInspect?: () => void;
}) {
  const text = (en: string, r: string) => ru ? r : en;
  const summary = loading ? text("Loading", "Загрузка") : !data.available ? text("Feed unavailable", "Нет связи с лентой") :
    data.total !== null ? "≥ "+usdCompact(data.total) : text("No reports in 24h", "За 24ч сообщений нет");
  return <article className={css.metricCard} data-hl-fills>
    <header><h3>{text("Liquidations · 24h", "Ликвидации · 24ч")}</h3>
      <span data-state={data.available ? "partial" : "missing"}>{text("Partial feed", "Частичная лента")}</span></header>
    <strong>{summary}</strong>
    <span className={css.metricCaption}>{text("Confirmed fills of tracked addresses", "Подтверждённые исполнения отслеживаемых адресов")}</span>
    <dl><div><dt>{text("Reported in 24h", "Сообщений за 24ч")}</dt><dd>{data.available ? data.count : text("Unknown", "Неизвестно")}</dd></div>
      <div><dt>{text("Last confirmed fill", "Последнее исполнение")}</dt><dd>{data.last !== null ? <time dateTime={new Date(data.last).toISOString()}>{utc(data.last)}</time> :
        data.available ? text("None available", "Нет сообщений") : text("Unknown", "Неизвестно")}</dd></div></dl>
    <footer>{text("Venue total is unknown; no report is not proof of zero liquidations.", "Итог по бирже неизвестен: отсутствие сообщений не означает ноль ликвидаций.")}
      {data.items.length>0 && onInspect && <button type="button" onClick={onInspect}>{text("View reported fills", "Открыть исполнения")} →</button>}</footer>
  </article>;
}
