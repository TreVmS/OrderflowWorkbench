import type { Bar, CandleCoverage } from "./types";

// Feed's aggregate Gold contract (docs/PRODUCT.md). These are requestable
// resolutions, NOT a claim that every instrument/date has a complete bucket.
const GOLD_COUNTS = { "5m": 1, "15m": 3, "1h": 12, "4h": 48, "1d": 288 } as const;
export const GOLD_TIMEFRAMES = Object.keys(GOLD_COUNTS) as (keyof typeof GOLD_COUNTS)[];
export function isGoldTimeframe(tf: string): tf is keyof typeof GOLD_COUNTS {
  return Object.prototype.hasOwnProperty.call(GOLD_COUNTS, tf);
}

type Row = Record<string, unknown>;
type Candle = Omit<Bar, "symbol" | "timeframe">;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;

function finite(v: unknown): number | null {
  if (typeof v !== "number" && (typeof v !== "string" || !v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function nonnegative(v: unknown): number | null {
  const n = finite(v);
  return n !== null && n >= 0 ? n : null;
}
export function timeframeMinutes(tf: string | null): number | null {
  // 1M is a calendar month on some venues, never silently interpret it as 1m.
  const m = tf?.match(/^([1-9]\d*)(m|h|H|d|D|w|W)$/);
  if (!m) return null;
  const n = Number(m[1]) * ({m:1,h:60,d:1440,w:10080}[m[2].toLowerCase()] ?? 0);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
// A venue may map canonical ETHUSDT to ETHUSD-PERP or ETH-USDT-SWAP. Avoid
// assuming all IDs are concatenated tickers. Compare only a recognized base,
// never reject an opaque native ID merely for its spelling or quote currency.
function namedBase(value: string | null): string | null {
  const s = value?.toUpperCase();
  if (!s) return null;
  const part = s.match(/^([A-Z0-9]+)[_:/-](?:USDT|USDC|USD)(?:$|[-_:])/)
    ?? s.match(/^([A-Z0-9]+?)(?:USDT|USDC|USD)(?:$|[-_:](?:PERP|SWAP))/);
  return part?.[1] === "XBT" ? "BTC" : part?.[1] ?? null;
}
function reportedSymbol(row: Row): string | null {
  return text(row.native_symbol) ?? text(row.symbol) ?? text(row.canonical_symbol) ?? text(row.instrument_code);
}
function assertScope(record: Row, timeframe: string, base: string | null, venue?: string) {
  const canonical = text(record.canonical_symbol) ?? text(record.instrument_code);
  const official = namedBase(canonical), symbol = text(record.symbol), stated = namedBase(symbol);
  const linkedNative = official === base && symbol !== null && symbol === text(record.native_symbol);
  if (base && (official && base !== official || stated && base !== stated && !linkedNative)) {
    throw new Error("Candle response instrument does not match request");
  }
  for (const label of [text(record.timeframe), text(record.interval)]) {
    if (!label || label === timeframe) continue;
    const n = timeframeMinutes(label);
    if (n === null || n !== timeframeMinutes(timeframe)) throw new Error("Candle response timeframe does not match request");
  }
  const exchange = text(record.exchange);
  if (venue && exchange && exchange.toLowerCase() !== venue.toLowerCase()) throw new Error("Candle response exchange does not match request");
}
function openTime(row: Row, gold: boolean): [string, number] | null {
  const v = row.ts ?? row.ts_open ?? row.timestamp;
  const numeric = typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v));
  let stamp = typeof v === "string" ? v.trim() : "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(stamp);
  const localClock = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(stamp);
  // Gold's calendar is UTC. A venue's unzoned session timestamp has no such
  // guarantee. Never let the viewer's time zone decide where a candle lands.
  if (!numeric) {
    if (day || localClock) {
      if (!gold) return null;
      stamp = day ? stamp + "T00:00:00Z" : stamp.replace(" ", "T") + "Z";
    } else if (!/(?:Z|UTC|GMT|[+-]\d{2}:?\d{2})$/i.test(stamp)) return null;
  }
  const ms = numeric ? Number(v) * (Number(v) < 1e12 ? 1000 : 1) : Date.parse(stamp);
  if (!Number.isFinite(ms) || ms <= 0 || ms > 8.64e15) return null;
  return [numeric || day || localClock ? new Date(ms).toISOString() : stamp, ms];
}

/** Interpret aggregate Gold's documented base, but never assign it to venue candles without evidence. */
function evidence(row: Row, envelope: Row, tf: string, venue?: string): CandleCoverage {
  const method = text(row.agg_method) ?? text(envelope.agg_method);
  const declaredBase = text(row.base_timeframe) ?? text(envelope.base_timeframe);
  const baseTimeframe = declaredBase ?? (!venue || method === "copy_5m" ? "5m" : null);
  const target = timeframeMinutes(tf), base = timeframeMinutes(baseTimeframe);
  const ratio = target !== null && base !== null ? target / base : null;
  const expected = ratio !== null && Number.isSafeInteger(ratio) && ratio >= 1 ? ratio : null;
  // Feed venue rollups report source_bars / expected_source_bars. A count
  // alone never tells us which native resolution produced a venue observation.
  const reportedExpected = venue ? nonnegative(row.expected_source_bars) : null;
  const venueExpected = reportedExpected !== null && Number.isSafeInteger(reportedExpected) && reportedExpected > 0 ? reportedExpected : null;
  const denominator = expected ?? venueExpected;
  const rawCount = row.n_base_bars ?? (venue ? row.source_bars : undefined);
  const count = nonnegative(rawCount);
  const actual = count !== null && Number.isSafeInteger(count) ? count : null;
  let state: CandleCoverage['state'] = "unreported";
  if ((baseTimeframe !== null && expected === null) || (!venue && base !== 5) ||
      (method === "copy_5m" && (base !== 5 || target !== 5)) ||
      (rawCount != null && actual === null) ||
      (venue && row.expected_source_bars != null && venueExpected === null) ||
      (venue && row.source_bars != null && actual !== nonnegative(row.source_bars)) ||
      (venueExpected !== null && expected !== null && expected !== venueExpected) ||
      (actual !== null && denominator !== null && (actual > denominator || (row.complete === true && actual !== denominator)))) state = "invalid";
  else if (actual === 0 || row.complete === false || row.partial === true) state = "partial";
  else if (actual !== null && denominator !== null) state = actual === denominator ? "full-count" : "partial";
  return {source: venue ? "venue" : "gold", baseTimeframe, actualBaseBars:actual, expectedBaseBars:denominator, method, state};
}

/** Source boundary: never relabel another resolution/venue, manufacture a missing
 * slot, or turn a known partial historical bucket into an observed candle. */
export type CandleBounds = { start?: number; end?: number };
export function readArcCandles(data: unknown, tf: string, symbol: string, venue?: string, bounds: CandleBounds = {}): Candle[] {
  const envelope = isRow(data) ? data : {};
  const meta = isRow(envelope.meta) ? envelope.meta : {};
  const base = namedBase(symbol);
  const checkQuote = (record: Row) => {
    const contract = text(record.canonical_symbol) ?? text(record.instrument_code) ?? (!venue ? text(record.symbol) : null);
    if (!contract) return;
    const pair = contract.toUpperCase().match(/^([A-Z0-9]+?)[_:/-]?(USDT|USDC|USD)(?:$|[-_:])/);
    const target = symbol.toUpperCase().match(/^([A-Z0-9]+?)(USDT|USDC|USD)$/);
    if (target && pair && pair[2] !== target[2]) throw new Error("Candle response instrument quote does not match request");
  };
  checkQuote(envelope);
  checkQuote(meta);
  assertScope(envelope, tf, base, venue);
  assertScope(meta, tf, base, venue);
  const pageSymbol = reportedSymbol(envelope) ?? reportedSymbol(meta);
  const hints = { agg_method: envelope.agg_method ?? meta.agg_method, base_timeframe: envelope.base_timeframe ?? meta.base_timeframe };
  const nowMs = Date.now();
  const requestedMinutes = timeframeMinutes(tf);
  const rows = Array.isArray(data) ? data : Array.isArray(envelope.data) ? envelope.data : [];
  const out: Candle[] = [];
  const goldBinMs = !venue && isGoldTimeframe(tf) ? GOLD_COUNTS[tf] * 300_000 : null;
  for (const row of rows) {
    if (!isRow(row)) continue;
    assertScope(row, tf, base, venue);
    checkQuote(row);
    const time = openTime(row, !venue);
    // Gold (including its 1d) is on a UTC grid. Venue calendars may differ.
    if (!time || time[1] > nowMs || (bounds.start != null && time[1] < bounds.start) ||
        (bounds.end != null && time[1] > bounds.end) || (goldBinMs !== null && time[1] % goldBinMs !== 0)) continue;
    const coverage = evidence(row, hints, tf, venue);
    coverage.reportedSymbol = reportedSymbol(row) ?? pageSymbol;
    // Even a full constituent count does not close an hour before its UTC boundary.
    if (coverage.state !== "invalid" && coverage.actualBaseBars !== 0 && requestedMinutes !== null &&
        nowMs < time[1] + requestedMinutes * 60_000) coverage.state = "forming";
    const open = finite(row.open), high = finite(row.high), low = finite(row.low), close = finite(row.close);
    // Aggregate calculations can differ by one floating-point rounding step. Do not
    // invent a repair for a visibly higher close or lower open than the source extrema.
    const tolerance = 8 * Number.EPSILON * Math.max(Math.abs(open ?? 0), Math.abs(high ?? 0), Math.abs(low ?? 0), Math.abs(close ?? 0));
    if (coverage.state !== "partial" && (open === null || high === null || low === null || close === null ||
        open <= 0 || high <= 0 || low <= 0 || close <= 0 || high < low || Math.max(open, close) - high > tolerance || low - Math.min(open, close) > tolerance)) coverage.state = "invalid";
    if (coverage.state === "partial" || coverage.state === "invalid") {
      out.push({ts_open:time[0], open:null, high:null, low:null, close:null, volume:null, turnover:null, coverage});
    } else {
      out.push({ts_open:time[0], open, high, low, close, volume:nonnegative(row.volume), turnover:nonnegative(row.turnover), coverage});
    }
  }
  return out;
}
