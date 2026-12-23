/**
 * Rolling estimators on OHLCV bars. Every output is aligned with its input
 * (one value per bar); windows that contain a missing observation yield null —
 * a gap is never filled with zero. Rolling moments use prefix sums, so each
 * estimator is O(n) regardless of the window length.
 */

export type Series = readonly number[];
export type Out = Array<number | null>;

const YEAR_MS = 365 * 24 * 3_600_000;

/** Bars per year from the median bar spacing (crypto trades 24/7). */
export function barsPerYear(timestampsMs: readonly number[]): number | null {
  const gaps: number[] = [];
  for (let i = 1; i < timestampsMs.length; i++) {
    const d = timestampsMs[i] - timestampsMs[i - 1];
    if (d > 0 && Number.isFinite(d)) gaps.push(d);
  }
  if (!gaps.length) return null;
  gaps.sort((a, b) => a - b);
  const mid = gaps[gaps.length >> 1];
  return mid > 0 ? YEAR_MS / mid : null;
}

export function logReturns(close: Series): number[] {
  const out = new Array<number>(close.length).fill(NaN);
  for (let i = 1; i < close.length; i++) {
    const a = close[i - 1];
    const b = close[i];
    if (a > 0 && b > 0) out[i] = Math.log(b / a);
  }
  return out;
}

/**
 * Prefix sums of (x − ref), (x − ref)² and the count of finite values. Shifting
 * by the first observation keeps price-level variances free of cancellation.
 */
class Prefix {
  readonly s: Float64Array;
  readonly s2: Float64Array;
  readonly c: Int32Array;
  private readonly ref: number;
  constructor(x: Series) {
    const n = x.length;
    this.s = new Float64Array(n + 1);
    this.s2 = new Float64Array(n + 1);
    this.c = new Int32Array(n + 1);
    let ref = 0;
    for (const v of x) if (Number.isFinite(v)) { ref = v; break; }
    this.ref = ref;
    for (let i = 0; i < n; i++) {
      const v = x[i] - ref;
      const ok = Number.isFinite(v);
      this.s[i + 1] = this.s[i] + (ok ? v : 0);
      this.s2[i + 1] = this.s2[i] + (ok ? v * v : 0);
      this.c[i + 1] = this.c[i] + (ok ? 1 : 0);
    }
  }
  /** Inclusive window [i − w + 1, i]; null unless every value is finite. */
  moments(i: number, w: number): { mean: number; variance: number } | null {
    const a = i - w + 1;
    if (a < 0 || w < 2) return null;
    if (this.c[i + 1] - this.c[a] !== w) return null;
    const sum = this.s[i + 1] - this.s[a];
    const sum2 = this.s2[i + 1] - this.s2[a];
    const centred = sum / w;
    const variance = Math.max(0, (sum2 - w * centred * centred) / (w - 1));
    return { mean: centred + this.ref, variance };
  }
  mean(i: number, w: number): number | null {
    const a = i - w + 1;
    if (a < 0 || w < 1 || this.c[i + 1] - this.c[a] !== w) return null;
    return (this.s[i + 1] - this.s[a]) / w + this.ref;
  }
}

function annualize(variancePerBar: number, perYear: number | null): number {
  return Math.sqrt(Math.max(0, variancePerBar) * (perYear ?? 1)) * 100;
}

/** Close-to-close realized volatility, annualized %. */
export function rvCloseToClose(close: Series, w: number, perYear: number | null): Out {
  const r = logReturns(close);
  const P = new Prefix(r);
  return r.map((_, i) => {
    const m = P.moments(i, w);
    return m ? annualize(m.variance, perYear) : null;
  });
}

/** Parkinson (1980) high–low estimator, annualized %. ~5× more efficient than close-to-close. */
export function rvParkinson(high: Series, low: Series, w: number, perYear: number | null): Out {
  const k = 1 / (4 * Math.LN2);
  const x = high.map((h, i) => (h > 0 && low[i] > 0 && h >= low[i] ? Math.log(h / low[i]) ** 2 : NaN));
  const P = new Prefix(x);
  return x.map((_, i) => {
    const m = P.mean(i, w);
    return m == null ? null : annualize(k * m, perYear);
  });
}

/** Garman–Klass (1980) OHLC estimator, annualized %. */
export function rvGarmanKlass(open: Series, high: Series, low: Series, close: Series, w: number, perYear: number | null): Out {
  const c = 2 * Math.LN2 - 1;
  const x = open.map((o, i) => {
    const h = high[i];
    const l = low[i];
    const cl = close[i];
    if (!(o > 0 && h > 0 && l > 0 && cl > 0) || h < l) return NaN;
    return 0.5 * Math.log(h / l) ** 2 - c * Math.log(cl / o) ** 2;
  });
  const P = new Prefix(x);
  return x.map((_, i) => {
    const m = P.mean(i, w);
    return m == null ? null : annualize(m, perYear);
  });
}

/** Rogers–Satchell term: drift-independent per-bar variance. */
function rsTerm(o: number, h: number, l: number, c: number): number {
  if (!(o > 0 && h > 0 && l > 0 && c > 0) || h < l) return NaN;
  return Math.log(h / c) * Math.log(h / o) + Math.log(l / c) * Math.log(l / o);
}

/** Yang–Zhang (2000): open gap + open-to-close + Rogers–Satchell, minimum-variance weight k. */
export function rvYangZhang(open: Series, high: Series, low: Series, close: Series, w: number, perYear: number | null): Out {
  const n = close.length;
  const gap = new Array<number>(n).fill(NaN);
  const oc = new Array<number>(n).fill(NaN);
  const rs = new Array<number>(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (i > 0 && open[i] > 0 && close[i - 1] > 0) gap[i] = Math.log(open[i] / close[i - 1]);
    if (open[i] > 0 && close[i] > 0) oc[i] = Math.log(close[i] / open[i]);
    rs[i] = rsTerm(open[i], high[i], low[i], close[i]);
  }
  const G = new Prefix(gap);
  const C = new Prefix(oc);
  const R = new Prefix(rs);
  const k = w > 1 ? 0.34 / (1.34 + (w + 1) / (w - 1)) : 0;
  return close.map((_, i) => {
    const g = G.moments(i, w);
    const c = C.moments(i, w);
    const r = R.mean(i, w);
    if (!g || !c || r == null) return null;
    return annualize(g.variance + k * c.variance + (1 - k) * r, perYear);
  });
}

/** (close − rolling mean) / rolling standard deviation. */
export function zScore(close: Series, w: number): Out {
  const P = new Prefix(close);
  return close.map((c, i) => {
    const m = P.moments(i, w);
    if (!m || !(m.variance > 0)) return null;
    return (c - m.mean) / Math.sqrt(m.variance);
  });
}

/** Bollinger %B: position of the close inside ±k·σ bands (0 = lower, 1 = upper). */
export function percentB(close: Series, w: number, k = 2): Out {
  const P = new Prefix(close);
  return close.map((c, i) => {
    const m = P.moments(i, w);
    if (!m || !(m.variance > 0)) return null;
    const sd = Math.sqrt(m.variance);
    return (c - (m.mean - k * sd)) / (2 * k * sd);
  });
}

/** The same w one-bar returns contain w − q + 1 overlapping q-bar returns.
 * Their sample variance needs at least two observations, not an earlier price. */
export function varianceRatioWindowFits(w: number, q: number): boolean {
  return Number.isSafeInteger(w) && Number.isSafeInteger(q) && q >= 2 && q < w;
}

/**
 * Lo–MacKinlay variance ratio VR(q) on overlapping q-bar log returns and the
 * implied Hurst exponent H = ½ + ln VR / (2 ln q). H > ½ trends, H < ½ mean-reverts.
 */
export function varianceRatio(close: Series, w: number, q: number): { vr: Out; hurst: Out } {
  const n = close.length;
  const vr: Out = new Array(n).fill(null);
  const hurst: Out = new Array(n).fill(null);
  if (!varianceRatioWindowFits(w, q)) return { vr, hurst };
  const r1 = logReturns(close);
  const rq = new Array<number>(n).fill(NaN);
  for (let i = q; i < n; i++) if (close[i] > 0 && close[i - q] > 0) rq[i] = Math.log(close[i] / close[i - q]);
  const P1 = new Prefix(r1);
  const Pq = new Prefix(rq);
  for (let i = 0; i < n; i++) {
    const a = P1.moments(i, w);
    const b = Pq.moments(i, w - q + 1);
    if (!a || !b || !(a.variance > 0)) continue;
    const ratio = b.variance / (q * a.variance);
    vr[i] = ratio;
    hurst[i] = ratio > 0 ? 0.5 + Math.log(ratio) / (2 * Math.log(q)) : null;
  }
  return { vr, hurst };
}

/** Kaufman efficiency ratio: net move / path length over w bars (0 = noise, 1 = straight line). */
export function efficiencyRatio(close: Series, w: number): Out {
  const n = close.length;
  const absMove = new Array<number>(n).fill(NaN);
  for (let i = 1; i < n; i++) if (Number.isFinite(close[i]) && Number.isFinite(close[i - 1])) absMove[i] = Math.abs(close[i] - close[i - 1]);
  const P = new Prefix(absMove);
  return close.map((c, i) => {
    if (i < w) return null;
    const path = P.mean(i, w);
    const prev = close[i - w];
    if (path == null || !Number.isFinite(prev) || !Number.isFinite(c)) return null;
    return path > 0 ? Math.abs(c - prev) / (path * w) : 0;
  });
}

/** Rolling lag-k autocorrelation of 1-bar log returns. */
export function returnAutocorr(close: Series, w: number, lag = 1): Out {
  const r = logReturns(close);
  const n = r.length;
  const lagged = new Array<number>(n).fill(NaN);
  const prod = new Array<number>(n).fill(NaN);
  for (let i = lag; i < n; i++) {
    lagged[i] = r[i - lag];
    if (Number.isFinite(r[i]) && Number.isFinite(r[i - lag])) prod[i] = r[i] * r[i - lag];
  }
  const A = new Prefix(r);
  const B = new Prefix(lagged);
  const AB = new Prefix(prod);
  return r.map((_, i) => {
    const a = A.moments(i, w);
    const b = B.moments(i, w);
    const ab = AB.mean(i, w);
    if (!a || !b || ab == null || !(a.variance > 0 && b.variance > 0)) return null;
    const cov = ((ab - a.mean * b.mean) * w) / (w - 1);
    return Math.max(-1, Math.min(1, cov / Math.sqrt(a.variance * b.variance)));
  });
}

/** Amihud (2002) illiquidity: mean |r| per $1M traded (volume × close as notional). */
export function amihud(close: Series, volume: Series, w: number): Out {
  const r = logReturns(close);
  const x = r.map((ri, i) => {
    const notional = close[i] * volume[i];
    return Number.isFinite(ri) && notional > 0 ? (Math.abs(ri) / notional) * 1e6 : NaN;
  });
  const P = new Prefix(x);
  return x.map((_, i) => P.mean(i, w));
}

/** Close vs rolling volume-weighted typical price, %. */
export function vwapDeviation(high: Series, low: Series, close: Series, volume: Series, w: number): Out {
  const pv = close.map((c, i) => {
    const tp = (high[i] + low[i] + c) / 3;
    return Number.isFinite(tp) && volume[i] >= 0 ? tp * volume[i] : NaN;
  });
  const v = volume.map((x) => (Number.isFinite(x) && x >= 0 ? x : NaN));
  const PV = new Prefix(pv);
  const V = new Prefix(v);
  return close.map((c, i) => {
    const a = PV.mean(i, w);
    const b = V.mean(i, w);
    if (a == null || b == null || !(b > 0)) return null;
    const vwap = a / b;
    return (c / vwap - 1) * 100;
  });
}

/**
 * Ornstein–Uhlenbeck half-life of log price from the AR(1) regression
 * Δx_t = α + β·x_{t−1}: t½ = −ln 2 / ln(1 + β) bars, defined for −1 < β < 0.
 */
export function halfLife(close: Series, w: number): Out {
  const n = close.length;
  const x = close.map((c) => (c > 0 ? Math.log(c) : NaN));
  const xPrev = new Array<number>(n).fill(NaN);
  const dx = new Array<number>(n).fill(NaN);
  const xy = new Array<number>(n).fill(NaN);
  for (let i = 1; i < n; i++) {
    xPrev[i] = x[i - 1];
    if (Number.isFinite(x[i]) && Number.isFinite(x[i - 1])) {
      dx[i] = x[i] - x[i - 1];
      xy[i] = dx[i] * x[i - 1];
    }
  }
  const X = new Prefix(xPrev);
  const Y = new Prefix(dx);
  const XY = new Prefix(xy);
  return close.map((_, i) => {
    const a = X.moments(i, w);
    const b = Y.mean(i, w);
    const c = XY.mean(i, w);
    if (!a || b == null || c == null || !(a.variance > 0)) return null;
    const beta = (((c - a.mean * b) * w) / (w - 1)) / a.variance;
    if (!(beta < 0 && beta > -1)) return null;
    return -Math.LN2 / Math.log(1 + beta);
  });
}

/** Rolling skewness and excess kurtosis of 1-bar log returns (sample-adjusted). */
export function returnMoments(close: Series, w: number): { skew: Out; kurt: Out } {
  const r = logReturns(close);
  const n = r.length;
  const skew: Out = new Array(n).fill(null);
  const kurt: Out = new Array(n).fill(null);
  const r3 = r.map((v) => v * v * v);
  const r4 = r.map((v) => v * v * v * v);
  const P = new Prefix(r);
  const P3 = new Prefix(r3);
  const P4 = new Prefix(r4);
  for (let i = 0; i < n; i++) {
    const m = P.moments(i, w);
    const m3raw = P3.mean(i, w);
    const m4raw = P4.mean(i, w);
    if (!m || m3raw == null || m4raw == null || !(m.variance > 0) || w < 4) continue;
    const mu = m.mean;
    const pop2 = (m.variance * (w - 1)) / w;
    const m2raw = pop2 + mu * mu;
    const c3 = m3raw - 3 * mu * m2raw + 2 * mu ** 3;
    const c4 = m4raw - 4 * mu * m3raw + 6 * mu * mu * m2raw - 3 * mu ** 4;
    const g1 = c3 / pop2 ** 1.5;
    const g2 = c4 / (pop2 * pop2) - 3;
    skew[i] = (Math.sqrt(w * (w - 1)) / (w - 2)) * g1;
    kurt[i] = ((w - 1) / ((w - 2) * (w - 3))) * ((w + 1) * g2 + 6);
  }
  return { skew, kurt };
}

/** O(n) simple moving average that tolerates gaps (null until a full finite window). */
export function rollingMean(x: Series, w: number): Out {
  const P = new Prefix(x);
  return x.map((_, i) => P.mean(i, w));
}
