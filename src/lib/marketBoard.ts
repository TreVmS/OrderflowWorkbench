/**
 * Market board: one shared shape for the server cache and the Market page.
 * Universe rows come from Feed gold/overview; per-symbol derivatives
 * (hourly candles, OI, CVD, basis) are folded into `MarketDerivs` for the
 * full instrument universe, prioritizing major and visible rows.
 */

import {DERIVATIVES_LIMIT_MS} from "./marketFreshness.ts";

export type MarketRow = {
  symbol: string;
  instrumentId?: number;
  price: number | null;
  chg24: number | null;
  vol24: number | null;
  oi: number | null;
  funding: number | null;
  ts: string | null;
  priceFrame?: "5m";
};

export const BOARD_MAJORS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT"];

// Older providers can keep symbols from past rotations in their response. Restrict
// both sides to the current universe before calculating rates or coverage.
export function derivativesUniverse(rows: MarketRow[], limit = rows.length) {
  const picked = new Map<string, MarketRow>();
  const bySymbol = new Map(rows.map(r => [r.symbol, r]));
  for (const symbol of BOARD_MAJORS) {
    const row = bySymbol.get(symbol);
    if (row && picked.size < limit) picked.set(symbol, row);
  }
  const ordered = [...rows].sort((a, b) => (b.oi??-1) - (a.oi??-1) || a.symbol.localeCompare(b.symbol));
  for (const r of ordered) {
    if (picked.size >= limit) break;
    picked.set(r.symbol, r);
  }
  return [...picked.values()];
}

export type HistorySeries = "ohlcv"|"ohlcv5m"|"oi"|"basis"|"cvd";
export type SeriesIssue = "unavailable"|"unsupported"|"insufficient"|"mismatch"|"access";
export type PriceMeasure = "chg1h" | "chg4h" | "rangePos";
export type GoldPriceEvidence = {
  frame: "5m" | "1h";
  at: number; // close time, not time of the request or last underlying trade
  referenceAt: number; // older close for a return; end of the completed range otherwise
};
export type MarketDerivs = {
  sampledAt?: number;
  /** Optional for older boards, which do not disclose the price observation times. */
  priceEvidence?: Partial<Record<PriceMeasure,GoldPriceEvidence>>;
  issues?: Partial<Record<HistorySeries,SeriesIssue>>;
  /** Hourly closes over the last ~24h, oldest first. */
  spark: number[];
  chg1h: number | null;
  chg4h: number | null;
  high24: number | null;
  low24: number | null;
  /** 0 = at the 24h low, 1 = at the 24h high. */
  rangePos: number | null;
  oiChg24: number | null;
  oiChg4h: number | null;
  /** (buy − sell) / (buy + sell) of aggressive volume over 24h, in %. */
  cvdImb24: number | null;
  /** Perp mark minus index, in basis points of index. */
  basisBps: number | null;
  /** Annualised realised volatility from hourly log returns, in %. */
  rv24: number | null;
};

export type StageState = "pending" | "active" | "done" | "failed";

export type BoardStage = {
  id: "overview" | "derivs";
  state: StageState;
  startedAt: number | null;
  finishedAt: number | null;
  done?: number;
  total?: number;
  attempt?: number;
  /** Duration of the last successful run, so the loader can say what is typical. */
  typicalMs?: number | null;
  error?: string | null;
};

export type MarketBoard = {
  status: "warming" | "ready" | "error";
  now: number;
  overviewAt: number | null;
  derivsAt: number | null;
  rows: MarketRow[];
  derivs: Record<string, MarketDerivs>;
  stages: BoardStage[];
};

const num = (v: unknown): number | null => {
  if (typeof v !== "number" && (typeof v !== "string" || !v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const nonnegative = (x: unknown) => { const n = num(x); return n !== null && n >= 0 ? n : null; };

export function overviewRow(raw: Record<string, unknown>): MarketRow | null {
  const symbol = String(raw.symbol ?? "").toUpperCase();
  if (!symbol) return null;
  return {
    symbol,
    ...(Number.isSafeInteger(raw.instrument_id)?{instrumentId: Number(raw.instrument_id)}:{}),
    price: num(raw.last_price),
    chg24: num(raw.price_change_pct_24h),
    vol24: nonnegative(raw.volume_usd_24h),
    oi: nonnegative(raw.open_interest_usd),
    funding: num(raw.funding_rate),
    ts: raw.ts != null ? String(raw.ts) : null,
    ...(raw.timeframe==="5m"?{priceFrame:"5m" as const}:{}),
  };
}

type Bar = { ts: number; [k: string]: number };

const HOUR = 3_600_000, FIVE = 300_000;

function goldTime(raw: unknown) {
  if (typeof raw === "number" || (typeof raw === "string" && /^\d+$/.test(raw))) {
    const n = Number(raw); return n * (n < 1e12 ? 1000 : 1);
  }
  if (typeof raw !== "string") return NaN;
  const s = raw.trim();
  return Date.parse(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(s) ? s.replace(" ","T") + "Z" : s);
}

/** Fields are independent: an absent high is not an absent close or a measured zero.
 * Duplicates agree, or the slot is quarantined. No forward-fill across holes. */
function series(rows: unknown, fields: string[], now: number, expectedBases?: number): Map<number, Bar> {
  const values = new Map<number, Bar>(), invalid = new Set<number>();
  for (const raw of Array.isArray(rows) ? rows : []) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>, ts = goldTime(r.ts ?? r.ts_open ?? r.timestamp);
    if (!Number.isFinite(ts) || ts > now || invalid.has(ts)) continue;
    const bar: Bar = {ts};
    let ok = r.partial !== true && r.complete !== false &&
      !(expectedBases !== undefined && r.n_base_bars != null && num(r.n_base_bars) !== expectedBases);
    for (const f of fields) {
      const v = num(r[f]);
      if (v === null || (["close","high","low","index_price"].includes(f) && v <= 0) ||
          (["buy_qty","sell_qty","open_interest_value"].includes(f) && v < 0)) { ok = false; break; }
      bar[f] = v;
    }
    if (fields.includes("high") && fields.includes("low") && bar.low > bar.high) ok = false;
    const older = values.get(ts);
    if (!ok || (older && fields.some(f => older[f] !== bar[f]))) { values.delete(ts); invalid.add(ts); }
    else values.set(ts, bar);
  }
  return values;
}

/** All consecutive hourly snapshots required by this particular statistic, ordered. */
function grid(values: Map<number,Bar>, last: number, count: number): Bar[] | null {
  const out: Bar[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const bar = values.get(last - i * HOUR); if (!bar) return null;
    out.push(bar);
  }
  return out;
}
function fresh(values: Map<number,Bar>, now:number): Bar | null {
  let latest:Bar|null = null;
  for (const row of values.values()) if (!latest || row.ts > latest.ts) latest = row;
  // OI and basis are snapshots within a Gold bucket, not candle closes. Keep
  // the latest observed hour (including a current snapshot) or its predecessor.
  return latest && latest.ts >= Math.floor(now/HOUR)*HOUR-HOUR ? latest : null;
}
const pct = (a: number | null | undefined, b: number | null | undefined) => {
  const value = a != null && b != null && b !== 0 ? (a/b-1)*100 : null;
  return value !== null && Number.isFinite(value) ? value : null;
};

/** Only Gold candle closes can enter these Gold returns. Overview last_price
 * may instead be a preferred bronze venue's 5m close; the current wire does
 * not identify the source. Its `ts` labels an opening bucket, not a live quote. */
export function foldDerivs(
  raw: { ohlcv?: unknown; ohlcv5m?: unknown; oi?: unknown; cvd?: unknown; basis?: unknown },
  now = Date.now(),
): MarketDerivs {
  const hourEnd = Math.floor(now/HOUR)*HOUR, lastClosed = hourEnd-HOUR;
  const closes = series(raw.ohlcv, ["close"], now, 12);
  const ranges = grid(series(raw.ohlcv, ["high","low"], now, 12),lastClosed,24);
  const retCloses = grid(closes,lastClosed,25);
  const flow = grid(series(raw.cvd,["buy_qty","sell_qty"],now,12),lastClosed,24);
  const oi = series(raw.oi, ["open_interest_value"], now,12);
  const lastOi = fresh(oi,now), lastBasis = fresh(series(raw.basis,["basis","index_price"],now,12),now);
  const fine = series(raw.ohlcv5m,["close"],now,1);

  const high24 = ranges ? Math.max(...ranges.map(b=>b.high)) : null;
  const low24 = ranges ? Math.min(...ranges.map(b=>b.low)) : null;
  // The actual endpoint times must differ by exactly the stated horizon.
  // Fine reads are already bounded to 80 min. Never fill a missing endpoint
  // from another venue, from a forming bar, or from the nearest odd timestamp.
  let fineEnd=0, fineClose:Bar|undefined;
  for(let end=Math.floor(now/FIVE)*FIVE;now-end<=DERIVATIVES_LIMIT_MS;end-=FIVE){
    const observed=fine.get(end-FIVE);
    if(observed){fineEnd=end;fineClose=observed;break;}
  }
  const hourlyClose=closes.get(lastClosed);
  const chg1h=fineClose?pct(fineClose.close,fine.get(fineEnd-HOUR-FIVE)?.close):null;
  const chg4h=pct(hourlyClose?.close,closes.get(lastClosed-4*HOUR)?.close);
  const priceEvidence:NonNullable<MarketDerivs["priceEvidence"]>={};
  if(chg1h!==null)priceEvidence.chg1h={frame:"5m",at:fineEnd,referenceAt:fineEnd-HOUR};
  if(chg4h!==null)priceEvidence.chg4h={frame:"1h",at:hourEnd,referenceAt:hourEnd-4*HOUR};

  // An otherwise fresh 5m close can still predate the completed hourly range.
  const useFineRange = fineClose !== undefined && fineEnd >= hourEnd;
  const last=useFineRange ? fineClose : hourlyClose;
  // A later Gold close can have broken the previous completed range. The
  // marker can sit at its boundary without extending the historical range.
  const rangePos = last && high24 != null && low24 != null && high24 > low24
    ? Math.max(0, Math.min(1, (last.close-low24)/(high24-low24))) : null;
  if(rangePos!==null)priceEvidence.rangePos={frame:useFineRange?"5m":"1h",at:useFineRange?fineEnd:hourEnd,referenceAt:hourEnd};

  const spark: number[] = [];
  for (let i=0;i<25;i++) {
    const b = closes.get(lastClosed - i*HOUR); if (!b) break; spark.unshift(b.close);
  }
  let rv24: number|null=null;
  if (retCloses) {
    const rets = retCloses.slice(1).map((b,i)=>Math.log(b.close)-Math.log(retCloses[i].close));
    const mean = rets.reduce((sum,r)=>sum+r,0)/rets.length;
    const variance = rets.reduce((sum,r)=>sum+(r-mean)**2,0)/(rets.length-1);
    rv24 = Math.sqrt(variance*24*365)*100;
  }
  const buy=flow?.reduce((sum,b)=>sum+b.buy_qty,0)??0, sell=flow?.reduce((sum,b)=>sum+b.sell_qty,0)??0;
  const oiChange = (hours:number) => lastOi ? pct(lastOi.open_interest_value,oi.get(lastOi.ts-hours*HOUR)?.open_interest_value) : null;
  return {
    spark, chg1h, chg4h, priceEvidence,
    high24,low24,rangePos,oiChg24:oiChange(24),oiChg4h:oiChange(4),
    cvdImb24:flow && Number.isFinite(buy+sell) && buy+sell>0 ? (buy-sell)/(buy+sell)*100 : null,
    basisBps:lastBasis ? (lastBasis.basis/lastBasis.index_price)*1e4 : null,rv24,
  };
}

/** 8h annualized scenario (three equal payments daily), not an assertion about venue settlement cadence. */
export const fundingApr = (rate: number | null) => (rate == null ? null : rate * 3 * 365 * 100);

export type Breadth = {
  total: number;
  up: number;
  down: number;
  flat: number;
  pctUp: number | null;
  median: number | null;
  volWeighted: number | null;
  totalOi: number | null;
  totalVol: number | null;
  /** Report counts for partial universe totals and matched turnover/OI. */
  universe: number; volCovered: number; oiCovered: number; turnoverMatched: number; turnoverRatio: number | null;
  oiWeightedFunding: number | null;
  fundingPos: number;
  fundingNeg: number;
  btc: MarketRow | null;
  altMinusBtc: number | null;
  /** Counts of 24h change per bucket edge, see BREADTH_EDGES. */
  histogram: number[];
};

export const BREADTH_EDGES = [-Infinity, -10, -5, -3, -1, 0, 1, 3, 5, 10, Infinity];

export const BREADTH_FLAT_PCT = 0.05;

/** The same half-open bins feed the histogram, keyboard labels and screener selection. */
export function breadthBucket(change: number | null): number {
  if (change == null || !Number.isFinite(change)) return -1;
  return BREADTH_EDGES.findIndex((lo, i) => change >= lo && change < BREADTH_EDGES[i+1]);
}
const signedEdge = (edge: number) => edge > 0 ? `+${edge}` : edge < 0 ? `−${Math.abs(edge)}` : "0";
export function breadthBucketLabels(i: number) {
  const lo=BREADTH_EDGES[i], hi=BREADTH_EDGES[i+1];
  if (lo === -Infinity) return {tick:`<${signedEdge(hi)}`, range:`< ${signedEdge(hi)}%`};
  if (hi === Infinity) return {tick:`≥${signedEdge(lo)}`,range:`≥ ${signedEdge(lo)}%`};
  return {tick:signedEdge(lo),range:`${signedEdge(lo)}% ≤ Δ < ${signedEdge(hi)}%`};
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function breadth(rows: MarketRow[]): Breadth {
  let up = 0, down = 0, flat = 0, totalOi = 0, totalVol = 0, volChg = 0, volW = 0, fW = 0, fOi = 0, fundingPos = 0, fundingNeg = 0;
  let volCovered = 0, oiCovered = 0, turnoverMatched = 0, matchedOi = 0, matchedVol = 0;
  const changes: number[] = [];
  const histogram = new Array(BREADTH_EDGES.length - 1).fill(0);
  const btc = rows.find((r) => r.symbol === "BTCUSDT") ?? null;
  const alts: number[] = [];
  for (const r of rows) {
    if (r.oi != null) { totalOi += r.oi; oiCovered++; }
    if (r.vol24 != null) { totalVol += r.vol24; volCovered++; }
    if (r.vol24 != null && r.oi != null) { matchedOi += r.oi; matchedVol += r.vol24; turnoverMatched++; }
    if (r.funding != null) {
      if (r.funding > 0) fundingPos++;
      else if (r.funding < 0) fundingNeg++;
      if (r.oi != null && r.oi > 0) { fW += r.funding * r.oi; fOi += r.oi; }
    }
    const c = r.chg24;
    const bin = breadthBucket(c);
    if (c == null || bin < 0) continue;
    changes.push(c);
    if (r.symbol !== "BTCUSDT") alts.push(c);
    if (c > BREADTH_FLAT_PCT) up++;
    else if (c < -BREADTH_FLAT_PCT) down++;
    else flat++;
    if (r.vol24 != null && r.vol24 > 0) { volChg += c * r.vol24; volW += r.vol24; }
    histogram[bin]++;
  }
  const altMed = median(alts);
  return {
    total: changes.length,
    up,
    down,
    flat,
    pctUp: changes.length ? (up / changes.length) * 100 : null,
    median: median(changes),
    volWeighted: volW > 0 ? volChg / volW : null,
    totalOi: oiCovered ? totalOi : null, totalVol: volCovered ? totalVol : null,
    universe: rows.length, oiCovered, volCovered, turnoverMatched, turnoverRatio: matchedOi > 0 ? matchedVol/matchedOi : null,
    oiWeightedFunding: fOi > 0 ? fW / fOi : null,
    fundingPos,
    fundingNeg,
    btc,
    altMinusBtc: altMed != null && btc?.chg24 != null ? altMed - btc.chg24 : null,
    histogram,
  };
}

export type Quadrant = "longsIn" | "shortsIn" | "shortsOut" | "longsOut";

/** Conventional names for signs only. Price and OI do not identify the initiating side. */
export function quadrant(chg: number | null, oiChg: number | null): Quadrant | null {
  if (chg == null || oiChg == null || !Number.isFinite(chg)||!Number.isFinite(oiChg)||chg===0||oiChg===0) return null;
  if (oiChg > 0) return chg > 0 ? "longsIn" : "shortsIn";
  return chg > 0 ? "shortsOut" : "longsOut";
}

const observed=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
/** Join measured 24h changes only by exact instrument. Keep axis points (true
 * zero changes) distinct from absent measurements and preserve unknown OI size. */
export function positioningPoints(rows:MarketRow[],derivs:Record<string,MarketDerivs>){
 return rows.flatMap(r=>{const oi=derivs[r.symbol]?.oiChg24,chg=r.chg24;
  if(!observed(oi)||!observed(chg))return [];
  return [{symbol:r.symbol,chg,oi,size:observed(r.oi)&&r.oi>=0?r.oi:null,q:quadrant(chg,oi)}];
 });
}

/** OI-weighted aggregate change of open interest across enriched symbols. */
export function aggregateOiChange(rows: MarketRow[], derivs: Record<string, MarketDerivs>): { pct: number | null; covered: number } {
  let now = 0, before = 0, covered = 0;
  for (const r of rows) {
    const d = derivs[r.symbol];
    if (!d || d.oiChg24 == null || r.oi == null || r.oi <= 0) continue;
    now += r.oi;
    before += r.oi / (1 + d.oiChg24 / 100);
    covered++;
  }
  return { pct: before > 0 ? (now / before - 1) * 100 : null, covered };
}

export type RegimeRead = { key: "trendUp" | "squeeze" | "pressure" | "deleverage" | "mixed" | "unavailable" | "flatOi"; tone: "bull" | "bear" | "neutral" };

/** Heuristic on observed price direction and OI. A flat or unknown price is not a decliner. */
export function regimeRead(b: Pick<Breadth,"up"|"down"|"total">, oiChg: number | null): RegimeRead {
  if (!b.total || oiChg == null || !Number.isFinite(oiChg)) return {key:"unavailable",tone:"neutral"};
  if (oiChg === 0) return {key:"flatOi",tone:"neutral"};
  if (b.up * 100 >= 60 * b.total) return {key: oiChg < 0 ? "squeeze" : "trendUp",tone:"bull"};
  if (b.down * 100 >= 60 * b.total) return {key: oiChg < 0 ? "deleverage" : "pressure",tone:"bear"};
  return {key:"mixed",tone:"neutral"};
}
