// Disk cache for closed history windows (candles, footprint) with an LRU size limit.
// A closed candle can still be backfilled: retain only validated pages, with a bounded lifetime.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, rmSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

/** A window is closed once its end is this far behind the clock (late trades, venue lag). */
export const CLOSED_AFTER_MS = 15 * 60_000;

const RULES = [
  { path: '/fixtures/footprint', end: 'to' },
  { path: '/fixtures/venue-candles', end: 'to' },
  { path: '/fixtures/candles', end: 'to' },
];

const candlePaths = new Set(['/fixtures/venue-candles', '/fixtures/candles']);
const isCandleRequest = (url) => candlePaths.has(url.pathname);
/** Full closed candles can still be revised after a backfill. Do not retain them indefinitely. */
export const candleCacheExpiry = (rawUrl, now = Date.now()) => isCandleRequest(new URL(rawUrl, 'http://localhost')) ? now + 15 * 60_000 : null;

function parseEnd(raw) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : null;
}

/** Cache key for a request, or null when the answer may still change. */
export function historyKey(method, rawUrl, authorization, now = Date.now()) {
  if (method !== 'GET') return null;
  const url = new URL(rawUrl, 'http://localhost');
  const rule = RULES.find((r) => r.path === url.pathname);
  if (!rule) return null;
  const end = parseEnd(url.searchParams.get(rule.end));
  if (end == null || end > now - CLOSED_AFTER_MS) return null;
  const params = [...url.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  // Plans can differ in what they see, so a session never reads another session's answers.
  const who = authorization ? createHash('sha256').update(authorization).digest('hex').slice(0, 16) : 'anon';
  // Isolate unchecked pre-upgrade candle entries; other endpoint caches are untouched.
  const version = isCandleRequest(url) ? 'candle-coverage-v4|' : '';
  return createHash('sha256').update(`${version}${url.pathname}?${new URLSearchParams(params)}|${who}`).digest('hex');
}

function tfMs(tf) {
  const m = typeof tf === 'string' && /^([1-9]\d*)(m|h|H|d|D|w|W)$/.exec(tf);
  return m ? Number(m[1]) * {m:6e4, h:36e5, d:864e5, w:6048e5}[m[2].toLowerCase()] : NaN;
}
const scalar = v => typeof v === 'number' || typeof v === 'string' && v.trim() ? Number(v) : NaN;

const normalSymbol = value => typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : null;

// This is a cache admission rule, not a market-name mapper. Forward legacy aliases
// unchanged to the client, but only pin an explicitly different name when the source
// itself links its native and canonical identifiers. Never guess a contract/quote.
function matchesCacheInstrument(item, requested) {
  if (!requested) return true;
  const canonical = normalSymbol(item.canonical_symbol ?? item.instrument_code);
  const primary = normalSymbol(item.symbol), native = normalSymbol(item.native_symbol);
  if (canonical && canonical !== requested) return false;
  if (primary && primary !== requested) return canonical === requested && primary === native;
  if (!primary && native && native !== requested) return canonical === requested;
  return true;
}

function cacheableCandles(payload, url, now) {
  const get = name => url.searchParams.get(name);
  const interval = get('timeframe') || get('interval'), step = tfMs(interval), venue = get('exchange');
  const instrument = normalSymbol(get('symbol')), gold = url.pathname === '/fixtures/candles';
  const limit = Number(get('limit')), until = parseEnd(get('to')), since = parseEnd(get('from'));
  const rows = Array.isArray(payload) ? payload : payload?.data, meta = payload?.meta ?? {};
  if (!Number.isSafeInteger(step) || !Number.isSafeInteger(limit) || limit < 1 || until == null ||
      !Array.isArray(rows) || rows.length !== limit || [payload,meta].some(x => x.partial === true || x.complete === false)) return false;
  // Only fully populated pages use the disk cache. A short page may be a listing boundary,
  // but it may also be backfill in progress. Never permanently pin an empty or gapped answer.
  const identityOK = item => matchesCacheInstrument(item, instrument) && [item.timeframe,item.interval].every(tf => tf == null || tfMs(tf) === step) &&
    (!venue || item.exchange == null || String(item.exchange).toLowerCase() === venue.toLowerCase());
  if (!identityOK(payload) || !identityOK(meta)) return false;
  let previous = null;
  for (const row of rows) {
    if (!row || !identityOK(row) || row.partial === true || row.complete === false) return false;
    if (!gold && (row.source_bars != null || row.expected_source_bars != null)) {
      const n = scalar(row.source_bars), expected = scalar(row.expected_source_bars);
      if (!Number.isSafeInteger(n) || n < 1 || n !== expected) return false;
    }
    const at = parseEnd(row.ts ?? row.ts_open ?? row.timestamp);
    if (at == null || at + step > now || (gold && at % step !== 0) || previous != null && at-previous !== step || since != null && at<since || at>until) return false;
    const [o,h,l,c] = [row.open,row.high,row.low,row.close].map(scalar);
    const tolerance = 8 * Number.EPSILON * Math.max(o,h,l,c);
    if (![o,h,l,c].every(x=>Number.isFinite(x) && x>0) || h<l ||
        Math.max(o,c)-h > tolerance || l-Math.min(o,c) > tolerance) return false;
    const method = row.agg_method ?? payload.agg_method ?? meta.agg_method;
    const baseTf = row.base_timeframe ?? payload.base_timeframe ?? meta.base_timeframe ??
      (gold || method === 'copy_5m' ? '5m' : null);
    if (gold && tfMs(baseTf) !== 300_000 ||
        method === 'copy_5m' && (tfMs(baseTf) !== 300_000 || step !== 300_000)) return false;
    if (baseTf != null) {
      const expected = step/tfMs(baseTf);
      if (!Number.isSafeInteger(expected) || expected < 1 || row.n_base_bars != null && scalar(row.n_base_bars) !== expected) return false;
    } else if (row.n_base_bars != null) return false; // ambiguous denominator, refetch rather than freeze
    previous = at;
  }
  // Venue upper bounds can be inclusive or exclusive. An older final bar is demonstrably stale.
  return previous !== null && until - previous <= step;
}

/** Unfinished pages remain visible as received, but a subsequent request must see repairs. */
export function isCompleteAnswer(body, rawUrl, now = Date.now()) {
  try {
    const data = JSON.parse(body.toString('utf8'));
    if (data?.barsReadComplete === false || data?.levelsReadComplete === false) return false;
    const url = rawUrl && new URL(rawUrl, 'http://localhost');
    return url && isCandleRequest(url) ? cacheableCandles(data, url, now) : true;
  } catch {
    return false;
  }
}

export class HistoryCache {
  constructor(dir, limitBytes) {
    this.dir = dir;
    this.limit = limitBytes;
    this.entriesDir = join(dir, 'entries');
    mkdirSync(this.entriesDir, { recursive: true });
    this.indexFile = join(dir, 'index.json');
    this.index = new Map();
    try {
      for (const [key, meta] of Object.entries(JSON.parse(readFileSync(this.indexFile, 'utf8')))) {
        if (existsSync(this.file(key))) this.index.set(key, meta);
      }
    } catch {
      /* first run or unreadable index: start empty */
    }
    this.saveTimer = null;
  }

  file(key) {
    return join(this.entriesDir, `${key}.gz`);
  }

  get bytes() {
    let total = 0;
    for (const meta of this.index.values()) total += meta.size;
    return total;
  }

  get(key, now = Date.now()) {
    const meta = this.index.get(key);
    if (!meta) return null;
    if (meta.expiresAt != null && now >= meta.expiresAt) { this.drop(key); this.scheduleSave(); return null; }
    try {
      const body = gunzipSync(readFileSync(this.file(key)));
      meta.used = Date.now();
      this.scheduleSave();
      return { body, contentType: meta.contentType };
    } catch {
      this.drop(key);
      return null;
    }
  }

  put(key, body, contentType, expiresAt = null) {
    const packed = gzipSync(body);
    if (packed.length > this.limit / 4) return;
    const tmp = `${this.file(key)}.tmp`;
    writeFileSync(tmp, packed);
    renameSync(tmp, this.file(key));
    this.index.set(key, { size: packed.length, used: Date.now(), contentType, expiresAt });
    this.evict();
    this.scheduleSave();
  }

  drop(key) {
    this.index.delete(key);
    rmSync(this.file(key), { force: true });
  }

  evict() {
    let total = this.bytes;
    if (total <= this.limit) return;
    const oldest = [...this.index.entries()].sort((a, b) => a[1].used - b[1].used);
    for (const [key, meta] of oldest) {
      if (total <= this.limit) break;
      this.drop(key);
      total -= meta.size;
    }
  }

  scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.save();
    }, 2000);
    this.saveTimer.unref?.();
  }

  save() {
    const tmp = `${this.indexFile}.tmp`;
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.index)));
    renameSync(tmp, this.indexFile);
  }
}
