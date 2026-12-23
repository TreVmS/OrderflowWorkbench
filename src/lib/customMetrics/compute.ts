import type { CandleCoverage, MetricPoint } from "@/lib/api/types";
import { timeframeMs } from "@/lib/chart/liveCandles";
import { isSessionStep } from "@/lib/chart/studies/sessionVwap";
import { customMetricDef, mergeCustomParams } from "@/lib/customMetrics/schema";
import {
  amihud,
  barsPerYear,
  efficiencyRatio,
  halfLife,
  percentB,
  returnAutocorr,
  returnMoments,
  rollingMean,
  rvCloseToClose,
  rvGarmanKlass,
  rvParkinson,
  rvYangZhang,
  varianceRatio,
  vwapDeviation,
  zScore,
} from "@/lib/quant/estimators";

export interface OhlcvBar {
  ts_open?: string;
  ts?: string;
  timeframe?: string;
  coverage?: CandleCoverage;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  close?: number | null;
  volume?: number | null;
}

function tsOf(bar: OhlcvBar): string {
  return String(bar.ts_open ?? bar.ts ?? "");
}

function num(v: number | null | undefined): number {
  return typeof v === "number" && Number.isFinite(v) ? v : NaN;
}

function clampPeriod(v: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(1, Math.min(500, Math.round(v)));
}

/** O(n) rolling mean; a window with a missing value stays null. */
function sma(values: number[], period: number): Array<number | null> {
  if (period < 1 || values.length < period) return Array(values.length).fill(null);
  return rollingMean(values, period);
}

function ema(values: Array<number | null>, period: number): Array<number | null> {
  const n = values.length;
  const out: Array<number | null> = Array(n).fill(null);
  if (period < 1 || n < period) return out;
  let start = 0;
  while (start < n && (values[start] == null || !Number.isFinite(values[start] as number))) {
    start += 1;
  }
  if (start + period > n) return out;
  let seed = 0;
  for (let i = 0; i < period; i++) {
    const v = values[start + i];
    if (v == null || !Number.isFinite(v)) return out;
    seed += v;
  }
  const k = 2 / (period + 1);
  out[start + period - 1] = seed / period;
  // A missing bar leaves a hole in the output but keeps the recursion state,
  // so one gap no longer blanks every later value.
  let state = seed / period;
  for (let i = start + period; i < n; i++) {
    const cur = values[i];
    if (cur == null || !Number.isFinite(cur)) continue;
    state = cur * k + state * (1 - k);
    out[i] = state;
  }
  return out;
}

function rsiWilder(close: number[], period: number): Array<number | null> {
  const n = close.length;
  const out: Array<number | null> = Array(n).fill(null);
  if (period < 1 || n < period + 1) return out;
  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < n; i++) {
    const d = close[i] - close[i - 1];
    if (!Number.isFinite(d)) {
      gains.push(0);
      losses.push(0);
    } else {
      gains.push(d > 0 ? d : 0);
      losses.push(d < 0 ? -d : 0);
    }
  }
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 0; i < period; i++) {
    if (!Number.isFinite(close[i + 1] - close[i])) return out;
    avgGain += gains[i];
    avgLoss += losses[i];
  }
  avgGain /= period;
  avgLoss /= period;
  const rsiOf = (g: number, l: number) => {
    if (l <= 0 && g <= 0) return null;
    if (l <= 0) return 100;
    if (g <= 0) return 0;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };
  out[period] = rsiOf(avgGain, avgLoss);
  for (let i = period; i < n - 1; i++) {
    // A missing close is not a zero move: skip the update and leave a hole.
    if (!Number.isFinite(close[i + 1] - close[i])) continue;
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    out[i + 1] = rsiOf(avgGain, avgLoss);
  }
  return out;
}

function atrWilder(
  high: number[],
  low: number[],
  close: number[],
  period: number,
): Array<number | null> {
  const n = Math.min(high.length, low.length, close.length);
  const tr: number[] = Array(n).fill(NaN);
  if (n === 0) return Array(n).fill(null);
  tr[0] = high[0] - low[0];
  for (let i = 1; i < n; i++) {
    const h = high[i];
    const l = low[i];
    const pc = close[i - 1];
    if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(pc)) continue;
    tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
  }
  const out: Array<number | null> = Array(n).fill(null);
  if (period < 1 || n < period) return out;
  let seed = 0;
  for (let i = 0; i < period; i++) {
    if (!Number.isFinite(tr[i])) return out;
    seed += tr[i];
  }
  out[period - 1] = seed / period;
  for (let i = period; i < n; i++) {
    const prev = out[i - 1];
    const cur = tr[i];
    if (prev == null || !Number.isFinite(cur)) continue;
    out[i] = (prev * (period - 1) + cur) / period;
  }
  return out;
}

/** Bar price picked by params.source (see PRICE_SOURCES). */
export function priceSource(bars: OhlcvBar[], source: number | undefined): number[] {
  const pick = (b: OhlcvBar): number => {
    const o = num(b.open), h = num(b.high), l = num(b.low), c = num(b.close);
    switch (source) {
      case 1: return o;
      case 2: return h;
      case 3: return l;
      case 4: return (h + l) / 2;
      case 5: return (h + l + c) / 3;
      case 6: return (o + h + l + c) / 4;
      default: return c;
    }
  };
  return bars.map(pick);
}

/** Simple moving average over an indicator output; a window touching a hole stays empty. */
function smoothOut(values: Array<number | null>, period: number): Array<number | null> {
  if (!(period > 1)) return values;
  return rollingMean(values.map((v) => (v == null ? NaN : v)), Math.round(period));
}

function toPoints(bars: OhlcvBar[], values: Array<number | null>): MetricPoint[] {
  return bars.map((bar, i) => {
    const v = values[i];
    return {
      ts_open: tsOf(bar),
      value: v == null || !Number.isFinite(v) ? null : v,
    };
  });
}

const UTC_DAY_MS = 86_400_000;

function utcSessionStart(at: number, reset: number): number {
  const day = Math.floor(at / UTC_DAY_MS) * UTC_DAY_MS;
  if (reset === 0) return day;
  const date = new Date(day);
  return day - UTC_DAY_MS * (reset === 2 ? date.getUTCDate() - 1 : (date.getUTCDay() + 6) % 7);
}

/** Candle HLC3 weighted by base volume; bands use the same observed weights.
 * Do not restart after a gap or equate unknown volume with a proved zero.
 * `step` comes from the requested chart interval, never from time differences
 * (those differences can themselves contain undetected missing candles). */
export function sessionVwap(bars: OhlcvBar[], reset: number, band: number, step: number | null): Array<number | null> {
  const out: Array<number | null> = Array(bars.length).fill(null);
  if (step === null || !isSessionStep(step)) return out;
  let anchor = NaN, previous = -Infinity, complete = false, pv = 0, pv2 = 0, volume = 0;
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i], stamp = tsOf(bar).trim();
    const t = /(?:Z|UTC|GMT|[+-]\d{2}:?\d{2})$/i.test(stamp) ? Date.parse(stamp) : NaN;
    if (!Number.isFinite(t) || t <= previous) {
      complete = false;
      if (t === previous) out[i - 1] = null;
      continue;
    }
    const start = utcSessionStart(t, reset);
    if (start !== anchor) {
      anchor = start;
      complete = t === start;
      pv = pv2 = volume = 0;
    } else if (t - previous !== step) complete = false;
    previous = t;
    if (!complete) continue;

    const coverage = bar.coverage?.state;
    const qty = num(bar.volume);
    if (coverage === "partial" || coverage === "invalid" || coverage === "forming" || !(qty >= 0)) {
      complete = false;
      continue;
    }
    if (qty > 0) {
      const h = num(bar.high), l = num(bar.low), c = num(bar.close);
      if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) {
        complete = false;
        continue;
      }
      const typical = (h + l + c) / 3;
      pv += typical * qty; pv2 += typical * typical * qty; volume += qty;
    }
    if (volume > 0) {
      const mean = pv / volume, sd = Math.sqrt(Math.max(0, pv2 / volume - mean * mean));
      out[i] = mean + band * sd;
    }
  }
  return out;
}

/** Compute a custom oscillator from OHLCV. Empty when the id is unknown. */
export function computeCustomMetric(
  metricId: string,
  params: Record<string, number> | null | undefined,
  bars: OhlcvBar[],
  step: number | null = null,
): MetricPoint[] {
  const def = customMetricDef(metricId);
  if (!def || bars.length === 0) return [];
  const p = mergeCustomParams(def, params);
  if (def.id === "custom.vwap") {
    const output = Math.round(p.output ?? 0), band = output === 1 ? 1 : output === 2 ? -1 : 0;
    const declared = bars[0].timeframe;
    const cadence = step ?? (declared && bars.every(b => b.timeframe === declared) ? timeframeMs(declared) : null);
    return toPoints(bars, sessionVwap(bars, Math.round(p.reset ?? 0), band, cadence));
  }
  const close = bars.map((b) => num(b.close));
  // Indicators that take a source read `price`; volatility and range estimators keep OHLC.
  const price = p.source ? priceSource(bars, p.source) : close;
  const high = bars.map((b) => num(b.high));
  const low = bars.map((b) => num(b.low));
  const volume = bars.map((b) => num(b.volume));
  const open = bars.map((b) => num(b.open));
  const perYear = barsPerYear(bars.map((b) => Date.parse(tsOf(b))));
  const len = (key: string, fallback: number) => {
    const v = p[key];
    return Number.isFinite(v) ? Math.max(2, Math.round(v)) : fallback;
  };
  let values: Array<number | null> = [];
  switch (def.id) {
    case "custom.log_return_x": {
      const lookback = Number.isFinite(p.x)
        ? Math.max(1, Math.min(2048, Math.round(p.x)))
        : 20;
      values = price.map((current, index) => {
        if (index < lookback || !Number.isFinite(current)) return null;
        const previous = price[index - lookback];
        if (!Number.isFinite(previous) || current <= 0 || previous <= 0) return null;
        return Math.log(current / previous);
      });
      break;
    }
    case "custom.rsi":
      values = rsiWilder(price, clampPeriod(p.length, 14));
      break;
    case "custom.sma":
      values = sma(price, clampPeriod(p.length, 20));
      break;
    case "custom.ema":
      values = ema(price, clampPeriod(p.length, 21));
      break;
    case "custom.macd": {
      const fast = ema(price, clampPeriod(p.fast, 12));
      const slow = ema(price, clampPeriod(p.slow, 26));
      const line = fast.map((a, i) => {
        const b = slow[i];
        if (a == null || b == null) return null;
        return a - b;
      });
      const signal = ema(line, clampPeriod(p.signal, 9));
      if (p.output === 1) {
        values = line;
        break;
      }
      if (p.output === 2) {
        values = signal;
        break;
      }
      values = line.map((macd, i) => {
        const sig = signal[i];
        if (macd == null || sig == null) return null;
        return macd - sig;
      });
      break;
    }
    case "custom.atr":
      values = atrWilder(high, low, close, clampPeriod(p.length, 14));
      break;
    case "custom.vol_sma":
      values = sma(volume, clampPeriod(p.length, 20));
      break;
    case "custom.rv_cc":
      values = rvCloseToClose(close, len("length", 96), perYear);
      break;
    case "custom.rv_parkinson":
      values = rvParkinson(high, low, len("length", 96), perYear);
      break;
    case "custom.rv_gk":
      values = rvGarmanKlass(open, high, low, close, len("length", 96), perYear);
      break;
    case "custom.rv_yz":
      values = rvYangZhang(open, high, low, close, len("length", 96), perYear);
      break;
    case "custom.zscore":
      values = zScore(price, len("length", 50));
      break;
    case "custom.pct_b":
      values = percentB(price, len("length", 20), Number.isFinite(p.k) ? p.k : 2);
      break;
    case "custom.hurst":
      values = varianceRatio(close, len("window", 500), len("q", 8)).hurst;
      break;
    case "custom.efficiency":
      values = efficiencyRatio(price, len("length", 20));
      break;
    case "custom.autocorr":
      values = returnAutocorr(close, len("window", 200), Number.isFinite(p.lag) ? Math.max(1, Math.round(p.lag)) : 1);
      break;
    case "custom.amihud":
      values = amihud(close, volume, len("length", 96));
      break;
    case "custom.vwap_dev":
      values = vwapDeviation(high, low, close, volume, len("length", 96));
      break;
    case "custom.half_life":
      values = halfLife(close, len("window", 500));
      break;
    case "custom.ret_skew":
      values = returnMoments(close, len("window", 500)).skew;
      break;
    case "custom.ret_kurt":
      values = returnMoments(close, len("window", 500)).kurt;
      break;
    default:
      return [];
  }
  return toPoints(bars, smoothOut(values, p.smooth ?? 1));
}
