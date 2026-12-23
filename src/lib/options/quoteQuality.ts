/** Quote age is measured on contract rows, not the stream heartbeat or HTTP receipt. All clocks are epoch ms. */
export type QuoteAge = "fresh" | "old" | "future" | "unknown";
export const DEFAULT_QUOTE_AGE_SECONDS = 60;
export function quoteWindow(seconds: number): number {
  return Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_QUOTE_AGE_SECONDS;
}
export function validTime(ms: number): boolean {
  return Number.isFinite(ms) && ms > 0 && ms <= 8_640_000_000_000_000;
}
export function quoteAge(ts: number, now: number, seconds: number): QuoteAge {
  if (!validTime(ts) || !validTime(now)) return "unknown";
  const age = now - ts;
  if (age < 0) return "future";
  return age < quoteWindow(seconds) * 1_000 ? "fresh" : "old";
}
export function quoteTimeUtc(ts: number): string | null {
  return validTime(ts) ? new Date(ts).toISOString() : null;
}
export function inspectQuotes(rows: readonly {ts: number;expTs?: number}[], now: number, seconds: number) {
  const result = { total: rows.length, fresh: 0, old: 0, future: 0, unknown: 0, expired: 0, latest: null as number | null };
  for (const row of rows) {
    if (row.expTs !== undefined && validTime(row.expTs) && row.expTs <= now) {result.expired++;continue;}
    const state = quoteAge(row.ts, now, seconds);
    result[state]++;
    if ((state === "fresh" || state === "old") && (result.latest === null || row.ts > result.latest)) result.latest = row.ts;
  }
  return result;
}
type Counts = ReturnType<typeof inspectQuotes>;
export type ChainQuality = "reading" | "unavailable" | "noRows" | "warming" | "expired" | "retained" | "outdated" | "unknown" | "partial" | "inWindow";
type FeedMeta = {availability: "ready"|"loading"|"unavailable"|"syncing"; snapshotRetained: boolean; stateStatus: string; syncing: boolean; chainError: string|null};
export function chainQuality(feed: FeedMeta, counts: Counts): ChainQuality {
  if (feed.availability === "loading") return "reading";
  if (feed.availability === "unavailable") return "unavailable";
  if (feed.snapshotRetained) return "retained";
  if (feed.stateStatus === "STALE") return "outdated";
  if (!counts.total) return feed.stateStatus === "READY" ? "noRows" : "warming";
  if (feed.availability !== "ready") return "warming";
  if (counts.total === counts.expired) return "expired";
  if (!counts.fresh) return counts.old ? "outdated" : "unknown";
  if (counts.fresh !== counts.total || feed.syncing || feed.chainError || feed.stateStatus !== "READY") return "partial";
  return "inWindow";
}

export type UsableChain<T> = { underlying: string; rows: T[]; spot: number; updated: number; source: string; threshold: number; stateVersion?:number; universeComplete?:boolean };
/** Transport/state observations and the last displayed chain can be different snapshots. Do not relabel the older rows. */
export function chooseChain<T>(current: UsableChain<T>, previous: UsableChain<T> | null, availability: FeedMeta["availability"]) {
  if (availability === "unavailable" || availability === "loading") return {shown: null, keep: null, retained: false};
  if (availability === "ready" && current.rows.length > 0) return {shown: current, keep: current, retained: false};
  if (availability === "syncing" && previous?.underlying === current.underlying) return {shown: previous, keep: previous, retained: true};
  return {shown: current, keep: null, retained: false};
}

export type QualityText = {heading:string; explanation:string};
const EN: Record<ChainQuality,QualityText> = {
 reading:{heading:"Reading option chain",explanation:"Waiting for the first chain snapshot."},
 unavailable:{heading:"Chain unavailable",explanation:"No accessible option-chain snapshot. Retry when Feed is reachable."},
 noRows:{heading:"No usable contracts",explanation:"The source reported a chain, but no eligible contract rows were returned."},
 warming:{heading:"Chain initializing",explanation:"The chain is not ready for full-chain calculations. Row counts are not evidence of fresh quotes."},
 expired:{heading:"Expired contracts only",explanation:"Every contract in this snapshot has reached expiry. There are no current contracts in these rows."},
 retained:{heading:"Last usable snapshot",explanation:"These are retained contract rows from before the current resync; they are not current quotes."},
 outdated:{heading:"Stale chain",explanation:"The source marked the chain stale, or none of the observed quotes is inside the freshness window."},
 unknown:{heading:"Quote time unverified",explanation:"No contract has a valid observation at or before this clock. Future and missing times do not count as fresh."},
 partial:{heading:"Partial quote coverage",explanation:"Some rows are old, expired, have no reliable time, or the source is degraded or resyncing. Metrics may mix observation times."},
 inWindow:{heading:"Quotes within window",explanation:"All displayed contract timestamps are within the freshness window. This does not prove a complete history or executable prices."},
};
const RU: typeof EN = {
 reading:{heading:"Читаем цепочку",explanation:"Ожидаем первый снимок опционной цепочки."},
 unavailable:{heading:"Цепочка недоступна",explanation:"Нет доступного снимка опционов. Повторите, когда Feed будет доступна."},
 noRows:{heading:"Нет подходящих контрактов",explanation:"Источник передал снимок, но подходящих строк контрактов нет."},
 warming:{heading:"Инициализация цепочки",explanation:"Цепочка ещё не готова для полного расчёта. Число строк не подтверждает свежесть котировок."},
 expired:{heading:"Только истёкшие контракты",explanation:"Все контракты снимка достигли срока исполнения. Действующих контрактов в этих строках нет."},
 retained:{heading:"Последний пригодный снимок",explanation:"Показаны сохранённые строки до пересинхронизации, а не текущие котировки."},
 outdated:{heading:"Устаревшие котировки",explanation:"Источник пометил цепочку как устаревшую либо ни одна котировка не попала в окно свежести."},
 unknown:{heading:"Время котировок не подтверждено",explanation:"Нет достоверных наблюдений на текущий момент. Будущие или пропущенные метки не считаются свежими."},
 partial:{heading:"Частичное покрытие котировок",explanation:"Часть строк устарела, истекла или без достоверного времени, либо источник восстанавливается. Метрики могут смешивать разное время наблюдения."},
 inWindow:{heading:"Котировки в пределах окна",explanation:"Все показанные метки контрактов попадают в окно свежести. Это не доказывает полноту истории или исполнимость цен."},
};
export function qualityText(state: ChainQuality, ru=false): QualityText {return (ru?RU:EN)[state];}

/** An absent or crossed IV market is not an observed tight spread. */
export function observedIvWidth(bid: number|null, ask: number|null): number | null {
  return bid!==null && ask!==null && Number.isFinite(bid) && Number.isFinite(ask) && ask>=bid && bid>0 ? ask-bid : null;
}
export function compareIvWidths(a: number|null, b:number|null): number {
  return a===null ? b===null ? 0 : 1 : b===null ? -1 : a-b;
}

export function sameUnderlying(reported:unknown,requested:string):boolean {
  return typeof reported==="string" && !!requested.trim() && reported.trim().toUpperCase()===requested.trim().toUpperCase();
}
